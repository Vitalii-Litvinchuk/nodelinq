/**
 * Batched async LINQ sequence implementation with:
 * - micro-batch pipeline protocol (`batches(batchSize)`)
 * - synchronous `isThenable()` fast path (zero wasted awaits)
 * - bounded concurrency (`ordered` / `unordered`)
 * - AbortSignal cancellation & `Symbol.asyncDispose` cleanup
 * - shape-preserving `.$` lowering (AsyncIterator -> lazy, Readable -> Readable,
 *   collections -> Promise<Lower<S, T>>)
 */

import type { Readable } from 'node:stream';
import {
  $,
  NumericPolicy,
  SequenceConsumedError,
  ShapeKind,
  type IEqualityComparer,
  type Lower,
  type ShapeDescriptor,
  type ShapeOfToken,
  type ShapeToken,
} from '@nodelinq/core';
import { isThenable, mapBoundedConcurrency } from './batch-helpers.ts';
import { ASYNC_CONFIG, ASYNC_MESSAGES } from './config.ts';
import type {
  AsyncIteratorShape,
  AsyncLower,
  AsyncOptions,
  AsyncSeq,
  NumericPolicyValue,
} from './contracts.ts';

const ASYNC_SEQ_BRAND = Symbol('nodelinq.async.sequence');
const INSPECT_CUSTOM = Symbol.for('nodejs.util.inspect.custom');

type ReadableConstructor = typeof Readable;

function getNodeReadableCtor(): ReadableConstructor | undefined {
  const proc = typeof process !== 'undefined' ? (process as { getBuiltinModule?: (id: string) => unknown }) : undefined;
  const stream = proc?.getBuiltinModule?.('node:stream') as { Readable?: ReadableConstructor } | undefined;
  return stream?.Readable;
}

type AsyncShapeMeta =
  | { readonly kind: 'async-iterator' }
  | { readonly kind: 'readable'; readonly objectMode: boolean; readonly highWaterMark: number }
  | { readonly kind: 'material'; readonly shape: ShapeDescriptor; readonly token?: ShapeToken };

/** Detect whether a runtime value is already an AsyncLinqSequence instance. */
export function isAsyncSequence(value: unknown): value is AsyncSeq<unknown, unknown> {
  return typeof value === 'object' && value !== null && ASYNC_SEQ_BRAND in value;
}

/**
 * Lift an AsyncIterable, Node.js Readable, or sync collection into a batched AsyncSeq.
 * Idempotent when passed an existing AsyncSeq.
 */
export function createAsyncSequence<T, S = AsyncIteratorShape>(
  source: unknown,
  batchSize: number = ASYNC_CONFIG.defaultBatchSize,
): AsyncSeq<T, S> {
  if (source === null || source === undefined) {
    throw new TypeError(ASYNC_MESSAGES.nullOrUndefinedSource);
  }
  if (isAsyncSequence(source)) {
    return source as unknown as AsyncSeq<T, S>;
  }
  if (batchSize <= 0 || !Number.isInteger(batchSize)) {
    throw new RangeError(ASYNC_MESSAGES.invalidBatchSize);
  }

  const ReadableCtor = getNodeReadableCtor();
  if (ReadableCtor !== undefined && source instanceof ReadableCtor) {
    const objectMode = source.readableObjectMode;
    const highWaterMark = source.readableHighWaterMark;
    const meta: AsyncShapeMeta = { kind: 'readable', objectMode, highWaterMark };
    let consumed = false;
    const batchFactory = async function* (): AsyncGenerator<readonly T[]> {
      if (consumed) {
        throw new SequenceConsumedError(ASYNC_MESSAGES.sequenceConsumed);
      }
      consumed = true;
      let batch: T[] = [];
      try {
        for await (const chunk of source) {
          batch.push(chunk as T);
          if (batch.length >= batchSize) {
            yield batch;
            batch = [];
          }
        }
        if (batch.length > 0) {
          yield batch;
        }
      } finally {
        if (!source.destroyed) {
          source.destroy();
        }
      }
    };
    return new BatchedAsyncSequence<T, S>(
      batchFactory,
      meta,
      NumericPolicy.Native,
      undefined,
      ASYNC_CONFIG.defaultConcurrency,
      batchSize,
      () => {
        if (!source.destroyed) {
          source.destroy();
        }
      },
    );
  }

  if (isAsyncIterable(source)) {
    const isSingleUse = typeof (source as { next?: unknown }).next === 'function';
    let consumed = false;
    const batchFactory = async function* (): AsyncGenerator<readonly T[]> {
      if (isSingleUse) {
        if (consumed) {
          throw new SequenceConsumedError(ASYNC_MESSAGES.sequenceConsumed);
        }
        consumed = true;
      }
      const iterator = (source as AsyncIterable<T>)[Symbol.asyncIterator]();
      let batch: T[] = [];
      try {
        let step = await iterator.next();
        while (!step.done) {
          batch.push(step.value);
          if (batch.length >= batchSize) {
            yield batch;
            batch = [];
          }
          step = await iterator.next();
        }
        if (batch.length > 0) {
          yield batch;
        }
      } finally {
        if (typeof iterator.return === 'function') {
          await iterator.return();
        }
      }
    };
    return new BatchedAsyncSequence<T, S>(
      batchFactory,
      { kind: 'async-iterator' },
      NumericPolicy.Native,
      undefined,
      ASYNC_CONFIG.defaultConcurrency,
      batchSize,
      async () => {
        if (typeof (source as { return?: () => unknown }).return === 'function') {
          await (source as { return: () => unknown }).return();
        }
      },
    );
  }

  if (typeof source === 'string' || Array.isArray(source) || isIterable(source) || ArrayBuffer.isView(source)) {
    const lifted = $(source);
    const meta: AsyncShapeMeta = { kind: 'material', shape: lifted.shape };
    const batchFactory = async function* (): AsyncGenerator<readonly T[]> {
      let batch: T[] = [];
      for (const item of lifted as Iterable<T>) {
        batch.push(item);
        if (batch.length >= batchSize) {
          yield batch;
          batch = [];
        }
      }
      if (batch.length > 0) {
        yield batch;
      }
    };
    return new BatchedAsyncSequence<T, S>(
      batchFactory,
      meta,
      NumericPolicy.Native,
      undefined,
      ASYNC_CONFIG.defaultConcurrency,
      batchSize,
      undefined,
    );
  }

  throw new TypeError(ASYNC_MESSAGES.unsupportedSource);
}

/**
 * Lift a batch-yielding source (such as `postgres.js .cursor(batchSize)`) directly
 * into a BatchedAsyncSequence without flattening rows through a per-item async generator.
 */
export function createBatchedAsyncSequence<T>(
  source: AsyncIterable<readonly T[]> | Iterable<readonly T[]>,
  options?: {
    readonly batchSize?: number;
    readonly signal?: AbortSignal;
    readonly cleanup?: () => void | Promise<void>;
  },
): AsyncSeq<T, AsyncIteratorShape> {
  if (source === null || source === undefined) {
    throw new TypeError(ASYNC_MESSAGES.nullOrUndefinedSource);
  }
  const batchSize = options?.batchSize ?? ASYNC_CONFIG.defaultBatchSize;
  if (batchSize <= 0 || !Number.isInteger(batchSize)) {
    throw new RangeError(ASYNC_MESSAGES.invalidBatchSize);
  }
  const signal = options?.signal;
  const userCleanup = options?.cleanup;
  const isAsync = isAsyncIterable(source);
  if (!isAsync && !isIterable(source)) {
    throw new TypeError(ASYNC_MESSAGES.unsupportedSource);
  }
  const isSingleUse = typeof (source as { next?: unknown }).next === 'function';
  let consumed = false;

  const batchFactory = async function* (): AsyncGenerator<readonly T[]> {
    if (isSingleUse) {
      if (consumed) {
        throw new SequenceConsumedError(ASYNC_MESSAGES.sequenceConsumed);
      }
      consumed = true;
    }
    try {
      if (isAsync) {
        for await (const batch of source as AsyncIterable<readonly T[]>) {
          signal?.throwIfAborted();
          if (batch.length > 0) {
            yield batch;
          }
        }
      } else {
        for (const batch of source as Iterable<readonly T[]>) {
          signal?.throwIfAborted();
          if (batch.length > 0) {
            yield batch;
          }
        }
      }
    } finally {
      if (userCleanup !== undefined) {
        await userCleanup();
      }
    }
  };

  return new BatchedAsyncSequence<T, AsyncIteratorShape>(
    batchFactory,
    { kind: 'async-iterator' },
    NumericPolicy.Native,
    signal,
    ASYNC_CONFIG.defaultConcurrency,
    batchSize,
    async () => {
      if (userCleanup !== undefined) {
        await userCleanup();
      }
      const closable = source as unknown as { return?: () => unknown };
      if (typeof closable.return === 'function') {
        await closable.return();
      }
    },
  );
}

/** Concrete batched async LINQ sequence. */
export class BatchedAsyncSequence<T, S = AsyncIteratorShape> implements AsyncSeq<T, S> {
  readonly [ASYNC_SEQ_BRAND] = true;
  private readonly batchFactory: () => AsyncIterable<readonly T[]>;
  private readonly meta: AsyncShapeMeta;
  private readonly numericPolicy: NumericPolicyValue;
  private readonly signal: AbortSignal | undefined;
  private readonly defaultConcurrency: number;
  private readonly batchSize: number;
  private readonly cleanup: (() => void | Promise<void>) | undefined;

  constructor(
    batchFactory: () => AsyncIterable<readonly T[]>,
    meta: AsyncShapeMeta,
    numericPolicy: NumericPolicyValue,
    signal: AbortSignal | undefined,
    defaultConcurrency: number,
    batchSize: number,
    cleanup: (() => void | Promise<void>) | undefined,
  ) {
    this.batchFactory = batchFactory;
    this.meta = meta;
    this.numericPolicy = numericPolicy;
    this.signal = signal;
    this.defaultConcurrency = defaultConcurrency;
    this.batchSize = batchSize;
    this.cleanup = cleanup;
  }

  get $(): AsyncLower<S, T> {
    if (this.meta.kind === 'async-iterator') {
      return this[Symbol.asyncIterator]() as unknown as AsyncLower<S, T>;
    }
    if (this.meta.kind === 'readable') {
      return this.toNodeReadable({
        objectMode: this.meta.objectMode,
        highWaterMark: this.meta.highWaterMark,
        signal: this.signal,
      }) as unknown as AsyncLower<S, T>;
    }
    return this.materializeToMeta(this.meta) as unknown as AsyncLower<S, T>;
  }

  private async materializeToMeta(meta: Extract<AsyncShapeMeta, { kind: 'material' }>): Promise<unknown> {
    const items = await this.toArray(this.signal);
    const token = meta.token ?? shapeToToken(meta.shape);
    const seq = $(items).numeric(this.numericPolicy);
    return seq.to(token);
  }

  private spawn<R, NextS = S>(
    factory: () => AsyncIterable<readonly R[]>,
    meta: AsyncShapeMeta = this.meta,
    policy: NumericPolicyValue = this.numericPolicy,
    signal: AbortSignal | undefined = this.signal,
    concurrency: number = this.defaultConcurrency,
  ): BatchedAsyncSequence<R, NextS> {
    return new BatchedAsyncSequence<R, NextS>(
      factory,
      meta,
      policy,
      signal,
      concurrency,
      this.batchSize,
      this.cleanup,
    );
  }

  batches(): AsyncIterable<readonly T[]> {
    return this.batchFactory();
  }

  async *[Symbol.asyncIterator](): AsyncIterableIterator<T> {
    for await (const batch of this.batchFactory()) {
      this.signal?.throwIfAborted();
      for (let i = 0; i < batch.length; i++) {
        yield batch[i] as T;
      }
    }
  }

  async [Symbol.asyncDispose](): Promise<void> {
    if (this.cleanup !== undefined) {
      await this.cleanup();
    }
  }

  where(
    predicate: (item: T, index: number, signal?: AbortSignal) => boolean | Promise<boolean>,
    options?: AsyncOptions,
  ): AsyncSeq<T, S> {
    const parent = this.batchFactory;
    const signal = options?.signal ?? this.signal;
    const concurrency = options?.concurrency ?? this.defaultConcurrency;
    const mode = options?.ordered ?? 'ordered';

    return this.spawn<T>(async function* () {
      let idx = 0;
      for await (const batch of parent()) {
        signal?.throwIfAborted();
        if (concurrency <= 1) {
          const out: T[] = [];
          for (let i = 0; i < batch.length; i++) {
            const item = batch[i] as T;
            const keepRaw = predicate(item, idx++, signal);
            const keep = isThenable(keepRaw) ? await keepRaw : keepRaw;
            if (keep) {
              out.push(item);
            }
          }
          if (out.length > 0) {
            yield out;
          }
        } else {
          const flags = await mapBoundedConcurrency(batch, predicate, idx, concurrency, mode, signal);
          idx += batch.length;
          const out: T[] = [];
          for (let i = 0; i < flags.length; i++) {
            if (flags[i]) {
              out.push(batch[i] as T);
            }
          }
          if (out.length > 0) {
            yield out;
          }
        }
      }
    }, this.meta, this.numericPolicy, signal);
  }

  select<R>(
    selector: (item: T, index: number, signal?: AbortSignal) => R | Promise<R>,
    options?: AsyncOptions,
  ): AsyncSeq<R, S> {
    const parent = this.batchFactory;
    const signal = options?.signal ?? this.signal;
    const concurrency = options?.concurrency ?? this.defaultConcurrency;
    const mode = options?.ordered ?? 'ordered';

    return this.spawn<R>(async function* () {
      let idx = 0;
      for await (const batch of parent()) {
        signal?.throwIfAborted();
        if (concurrency <= 1) {
          const out: R[] = [];
          for (let i = 0; i < batch.length; i++) {
            const raw = selector(batch[i] as T, idx++, signal);
            out.push(isThenable(raw) ? await raw : raw);
          }
          yield out;
        } else {
          yield await mapBoundedConcurrency(batch, selector, idx, concurrency, mode, signal);
          idx += batch.length;
        }
      }
    }, this.meta, this.numericPolicy, signal);
  }

  selectMany<R>(
    selector: (item: T, index: number) => Iterable<R> | AsyncIterable<R> | Promise<Iterable<R> | AsyncIterable<R>>,
    options?: AsyncOptions,
  ): AsyncSeq<R, S> {
    const parent = this.batchFactory;
    const signal = options?.signal ?? this.signal;
    const batchSize = options?.batchSize ?? this.batchSize;
    return this.spawn<R>(async function* () {
      let idx = 0;
      let out: R[] = [];
      for await (const batch of parent()) {
        signal?.throwIfAborted();
        for (let i = 0; i < batch.length; i++) {
          const raw = selector(batch[i] as T, idx++);
          const inner = isThenable(raw) ? await raw : raw;
          if (isAsyncIterable(inner)) {
            for await (const v of inner as AsyncIterable<R>) {
              out.push(v);
              if (out.length >= batchSize) {
                yield out;
                out = [];
              }
            }
          } else {
            for (const v of inner as Iterable<R>) {
              out.push(v);
              if (out.length >= batchSize) {
                yield out;
                out = [];
              }
            }
          }
        }
      }
      if (out.length > 0) {
        yield out;
      }
    }, this.meta, this.numericPolicy, signal);
  }

  skip(count: number): AsyncSeq<T, S> {
    if (count <= 0) {
      return this;
    }
    const parent = this.batchFactory;
    return this.spawn<T>(async function* () {
      let remaining = Math.floor(count);
      for await (const batch of parent()) {
        if (remaining >= batch.length) {
          remaining -= batch.length;
          continue;
        }
        if (remaining > 0) {
          yield batch.slice(remaining);
          remaining = 0;
        } else {
          yield batch;
        }
      }
    });
  }

  take(count: number): AsyncSeq<T, S> {
    const limit = Math.max(0, Math.floor(count));
    const parent = this.batchFactory;
    return this.spawn<T>(async function* () {
      if (limit === 0) {
        return;
      }
      let remaining = limit;
      for await (const batch of parent()) {
        if (batch.length <= remaining) {
          yield batch;
          remaining -= batch.length;
          if (remaining === 0) {
            return;
          }
        } else {
          yield batch.slice(0, remaining);
          return;
        }
      }
    });
  }

  skipWhile(predicate: (item: T, index: number) => boolean | Promise<boolean>): AsyncSeq<T, S> {
    const parent = this.batchFactory;
    return this.spawn<T>(async function* () {
      let skipping = true;
      let idx = 0;
      for await (const batch of parent()) {
        if (!skipping) {
          yield batch;
          continue;
        }
        const out: T[] = [];
        for (let i = 0; i < batch.length; i++) {
          const item = batch[i] as T;
          if (skipping) {
            const raw = predicate(item, idx++);
            const drop = isThenable(raw) ? await raw : raw;
            if (!drop) {
              skipping = false;
              out.push(item);
            }
          } else {
            out.push(item);
          }
        }
        if (out.length > 0) {
          yield out;
        }
      }
    });
  }

  takeWhile(predicate: (item: T, index: number) => boolean | Promise<boolean>): AsyncSeq<T, S> {
    const parent = this.batchFactory;
    return this.spawn<T>(async function* () {
      let idx = 0;
      for await (const batch of parent()) {
        const out: T[] = [];
        for (let i = 0; i < batch.length; i++) {
          const item = batch[i] as T;
          const raw = predicate(item, idx++);
          const keep = isThenable(raw) ? await raw : raw;
          if (!keep) {
            if (out.length > 0) {
              yield out;
            }
            return;
          }
          out.push(item);
        }
        if (out.length > 0) {
          yield out;
        }
      }
    });
  }

  distinct(comparer?: IEqualityComparer<T>): AsyncSeq<T, S> {
    const parent = this.batchFactory;
    return this.spawn<T>(async function* () {
      const seen = new Set<T>();
      const customSeen: T[] = [];
      for await (const batch of parent()) {
        const out: T[] = [];
        for (let i = 0; i < batch.length; i++) {
          const item = batch[i] as T;
          if (comparer === undefined) {
            if (!seen.has(item)) {
              seen.add(item);
              out.push(item);
            }
          } else if (!customSeen.some((x) => comparer.equals(x, item))) {
            customSeen.push(item);
            out.push(item);
          }
        }
        if (out.length > 0) {
          yield out;
        }
      }
    });
  }

  distinctBy<K>(keySelector: (item: T) => K | Promise<K>, comparer?: IEqualityComparer<K>): AsyncSeq<T, S> {
    const parent = this.batchFactory;
    return this.spawn<T>(async function* () {
      const seen = new Set<K>();
      const customSeen: K[] = [];
      for await (const batch of parent()) {
        const out: T[] = [];
        for (let i = 0; i < batch.length; i++) {
          const item = batch[i] as T;
          const raw = keySelector(item);
          const key = isThenable(raw) ? await raw : raw;
          if (comparer === undefined) {
            if (!seen.has(key)) {
              seen.add(key);
              out.push(item);
            }
          } else if (!customSeen.some((x) => comparer.equals(x, key))) {
            customSeen.push(key);
            out.push(item);
          }
        }
        if (out.length > 0) {
          yield out;
        }
      }
    });
  }

  buffer(size: number): AsyncSeq<T[], AsyncIteratorShape> {
    if (size <= 0 || !Number.isInteger(size)) {
      throw new RangeError(ASYNC_MESSAGES.invalidBatchSize);
    }
    const parent = this.batchFactory;
    return this.spawn<T[], AsyncIteratorShape>(async function* () {
      let current: T[] = [];
      for await (const batch of parent()) {
        for (let i = 0; i < batch.length; i++) {
          current.push(batch[i] as T);
          if (current.length === size) {
            yield [current];
            current = [];
          }
        }
      }
      if (current.length > 0) {
        yield [current];
      }
    }, { kind: 'async-iterator' });
  }

  concat(other: Iterable<T> | AsyncIterable<T>): AsyncSeq<T, S> {
    const parent = this.batchFactory;
    const batchSize = this.batchSize;
    return this.spawn<T>(async function* () {
      for await (const batch of parent()) {
        yield batch;
      }
      let extra: T[] = [];
      if (isAsyncIterable(other)) {
        for await (const item of other as AsyncIterable<T>) {
          extra.push(item);
          if (extra.length >= batchSize) {
            yield extra;
            extra = [];
          }
        }
      } else {
        for (const item of other as Iterable<T>) {
          extra.push(item);
          if (extra.length >= batchSize) {
            yield extra;
            extra = [];
          }
        }
      }
      if (extra.length > 0) {
        yield extra;
      }
    });
  }

  numeric(policy: NumericPolicyValue): AsyncSeq<T, S> {
    return this.spawn<T>(this.batchFactory, this.meta, policy);
  }

  withSignal(signal: AbortSignal): AsyncSeq<T, S> {
    return this.spawn<T>(this.batchFactory, this.meta, this.numericPolicy, signal);
  }

  withConcurrency(concurrency: number): AsyncSeq<T, S> {
    if (concurrency <= 0 || !Number.isInteger(concurrency)) {
      throw new RangeError(ASYNC_MESSAGES.invalidConcurrency);
    }
    return this.spawn<T>(this.batchFactory, this.meta, this.numericPolicy, this.signal, concurrency);
  }

  as<Tok extends ShapeToken>(target: Tok): AsyncSeq<T, ShapeOfToken<Tok>> {
    const meta: AsyncShapeMeta = {
      kind: 'material',
      shape: {
        kind: ShapeKind.Array,
        ctor: target as Function,
        unit: 'code-point',
        readonlyMode: 'mutable',
        ctorName: target.name,
      },
      token: target,
    };
    return this.spawn<T, ShapeOfToken<Tok>>(this.batchFactory, meta);
  }

  async to<Tok extends ShapeToken>(target: Tok, signal?: AbortSignal): Promise<Lower<ShapeOfToken<Tok>, T>> {
    const items = await this.toArray(signal);
    return $(items).numeric(this.numericPolicy).to(target);
  }

  toNodeReadable(options?: { readonly highWaterMark?: number; readonly objectMode?: boolean; readonly signal?: AbortSignal }): Readable {
    const ReadableCtor = getNodeReadableCtor();
    if (ReadableCtor === undefined) {
      throw new TypeError('Node.js Readable streams are not available in this runtime.');
    }
    const objectMode = options?.objectMode ?? (this.meta.kind === 'readable' ? this.meta.objectMode : true);
    const highWaterMark = options?.highWaterMark ?? (this.meta.kind === 'readable' ? this.meta.highWaterMark : 64 * 1024);
    const signal = options?.signal ?? this.signal;
    return ReadableCtor.from(this[Symbol.asyncIterator](), { objectMode, highWaterMark, signal });
  }

  async toArray(signal?: AbortSignal): Promise<T[]> {
    const eff = signal ?? this.signal;
    const out: T[] = [];
    for await (const batch of this.batchFactory()) {
      eff?.throwIfAborted();
      for (let i = 0; i < batch.length; i++) {
        out.push(batch[i] as T);
      }
    }
    return out;
  }

  async toSet(signal?: AbortSignal): Promise<Set<T>> {
    const eff = signal ?? this.signal;
    const out = new Set<T>();
    for await (const batch of this.batchFactory()) {
      eff?.throwIfAborted();
      for (let i = 0; i < batch.length; i++) {
        out.add(batch[i] as T);
      }
    }
    return out;
  }

  async toMap<K, V = T>(keySelector: (item: T) => K, valueSelector?: (item: T) => V): Promise<Map<K, V>> {
    const out = new Map<K, V>();
    for await (const batch of this.batchFactory()) {
      this.signal?.throwIfAborted();
      for (let i = 0; i < batch.length; i++) {
        const item = batch[i] as T;
        out.set(keySelector(item), valueSelector ? valueSelector(item) : (item as unknown as V));
      }
    }
    return out;
  }

  async firstOrDefault(predicate?: (item: T) => boolean | Promise<boolean>): Promise<T | undefined> {
    for await (const batch of this.batchFactory()) {
      this.signal?.throwIfAborted();
      for (let i = 0; i < batch.length; i++) {
        const item = batch[i] as T;
        if (predicate === undefined) {
          return item;
        }
        const raw = predicate(item);
        if (isThenable(raw) ? await raw : raw) {
          return item;
        }
      }
    }
    return undefined;
  }

  async first(predicate?: (item: T) => boolean | Promise<boolean>): Promise<T> {
    for await (const batch of this.batchFactory()) {
      this.signal?.throwIfAborted();
      for (let i = 0; i < batch.length; i++) {
        const item = batch[i] as T;
        if (predicate === undefined) {
          return item;
        }
        const raw = predicate(item);
        if (isThenable(raw) ? await raw : raw) {
          return item;
        }
      }
    }
    throw new Error(ASYNC_MESSAGES.emptySequence);
  }

  async last(predicate?: (item: T) => boolean | Promise<boolean>): Promise<T> {
    let found = false;
    let lastItem: T | undefined;
    for await (const batch of this.batchFactory()) {
      this.signal?.throwIfAborted();
      for (let i = 0; i < batch.length; i++) {
        const item = batch[i] as T;
        if (predicate === undefined) {
          found = true;
          lastItem = item;
        } else {
          const raw = predicate(item);
          if (isThenable(raw) ? await raw : raw) {
            found = true;
            lastItem = item;
          }
        }
      }
    }
    if (!found) {
      throw new Error(ASYNC_MESSAGES.emptySequence);
    }
    return lastItem as T;
  }

  async count(predicate?: (item: T) => boolean | Promise<boolean>): Promise<number> {
    let total = 0;
    for await (const batch of this.batchFactory()) {
      this.signal?.throwIfAborted();
      if (predicate === undefined) {
        total += batch.length;
      } else {
        for (let i = 0; i < batch.length; i++) {
          const raw = predicate(batch[i] as T);
          if (isThenable(raw) ? await raw : raw) {
            total++;
          }
        }
      }
    }
    return total;
  }

  async countBy<K>(keySelector: (item: T) => K): Promise<Map<K, number>> {
    const out = new Map<K, number>();
    for await (const batch of this.batchFactory()) {
      this.signal?.throwIfAborted();
      for (let i = 0; i < batch.length; i++) {
        const key = keySelector(batch[i] as T);
        out.set(key, (out.get(key) ?? 0) + 1);
      }
    }
    return out;
  }

  async aggregateBy<K, TAcc>(
    keySelector: (item: T) => K,
    seed: TAcc | ((key: K) => TAcc),
    func: (acc: TAcc, item: T) => TAcc | Promise<TAcc>,
  ): Promise<Map<K, TAcc>> {
    const out = new Map<K, TAcc>();
    const seedIsFn = typeof seed === 'function';
    for await (const batch of this.batchFactory()) {
      this.signal?.throwIfAborted();
      for (let i = 0; i < batch.length; i++) {
        const item = batch[i] as T;
        const key = keySelector(item);
        const current = out.has(key)
          ? (out.get(key) as TAcc)
          : seedIsFn
            ? (seed as (k: K) => TAcc)(key)
            : seed;
        const raw = func(current, item);
        out.set(key, isThenable(raw) ? await raw : raw);
      }
    }
    return out;
  }

  async any(predicate?: (item: T) => boolean | Promise<boolean>): Promise<boolean> {
    for await (const batch of this.batchFactory()) {
      this.signal?.throwIfAborted();
      for (let i = 0; i < batch.length; i++) {
        if (predicate === undefined) {
          return true;
        }
        const raw = predicate(batch[i] as T);
        if (isThenable(raw) ? await raw : raw) {
          return true;
        }
      }
    }
    return false;
  }

  async all(predicate: (item: T) => boolean | Promise<boolean>): Promise<boolean> {
    for await (const batch of this.batchFactory()) {
      this.signal?.throwIfAborted();
      for (let i = 0; i < batch.length; i++) {
        const raw = predicate(batch[i] as T);
        if (!(isThenable(raw) ? await raw : raw)) {
          return false;
        }
      }
    }
    return true;
  }

  async reduce<TAcc>(seed: TAcc, reducer: (acc: TAcc, item: T) => TAcc | Promise<TAcc>): Promise<TAcc> {
    let acc = seed;
    for await (const batch of this.batchFactory()) {
      this.signal?.throwIfAborted();
      for (let i = 0; i < batch.length; i++) {
        const raw = reducer(acc, batch[i] as T);
        acc = isThenable(raw) ? await raw : raw;
      }
    }
    return acc;
  }

  async forEach(action: (item: T, index: number) => void | Promise<void>): Promise<void> {
    let idx = 0;
    for await (const batch of this.batchFactory()) {
      this.signal?.throwIfAborted();
      for (let i = 0; i < batch.length; i++) {
        const raw = action(batch[i] as T, idx++);
        if (isThenable(raw)) {
          await raw;
        }
      }
    }
  }

  [INSPECT_CUSTOM](): string {
    return `AsyncSeq<${this.meta.kind}> [lazy, not inspected]`;
  }
}

function shapeToToken(shape: ShapeDescriptor): ShapeToken {
  switch (shape.kind) {
    case ShapeKind.String:
      return String;
    case ShapeKind.Set:
    case ShapeKind.ReadonlySet:
      return Set;
    case ShapeKind.Map:
    case ShapeKind.ReadonlyMap:
      return Map;
    case ShapeKind.Buffer:
      return typeof Buffer !== 'undefined' ? Buffer : Uint8Array;
    case ShapeKind.Typed:
      return shape.ctor as ShapeToken;
    default:
      return Array;
  }
}

function isAsyncIterable(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { [Symbol.asyncIterator]?: unknown })[Symbol.asyncIterator] === 'function'
  );
}

function isIterable(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { [Symbol.iterator]?: unknown })[Symbol.iterator] === 'function'
  );
}
