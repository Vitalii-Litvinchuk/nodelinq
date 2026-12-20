/**
 * Multi-core ParallelSeq implementation backed by Node.js worker_threads:
 * - Zero-copy SharedArrayBuffer 2-pass compaction (`count-then-write`) for TypedArrays & Buffer.
 * - Range or Chunk postMessage execution for general arrays/iterables.
 * - Automatic single-thread fallback below `minElementsThreshold` or when code generation is disabled.
 */

import { availableParallelism } from 'node:os';
import {
  $,
  NumericPolicy,
  ShapeKind,
  type Lower,
  type ShapeDescriptor,
  type ShapeToken,
} from '@nodelinq/core';
import { PARALLEL_CONFIG, PARALLEL_MESSAGES } from './config.ts';
import type {
  NumericPolicyValue,
  ParallelFallbackMode,
  ParallelOptions,
  ParallelPartitioning,
  ParallelSeq,
  ParallelStage,
} from './contracts.ts';
import {
  canGenerateCode,
  executeParallelTasks,
  validateSerializableFn,
} from './worker-pool.ts';

let warnedFallback = false;

/** Error raised when a callback cannot be serialized for worker_threads. */
export class ParallelSerializationError extends TypeError {
  readonly code = 'NODELINQ_PARALLEL_SERIALIZATION';
}

/** Error raised when dynamic code generation is disabled and fallbackMode is 'throw'. */
export class ParallelUnavailableError extends Error {
  readonly code = 'NODELINQ_PARALLEL_UNAVAILABLE';
}

/** Create a ParallelSeq over any Array, TypedArray, Buffer, or Iterable. */
export function createParallelSequence<
  T,
  S,
  TEnv extends Record<string, unknown> = Record<string, never>,
>(
  source: unknown,
  options?: ParallelOptions<TEnv>,
): ParallelSeq<T, S, TEnv> {
  if (source === null || source === undefined) {
    throw new TypeError(PARALLEL_MESSAGES.nullOrUndefinedSource);
  }
  const degree = options?.degreeOfParallelism ?? Math.max(1, availableParallelism() - 1);
  const partitioning: ParallelPartitioning = options?.partitioning ?? 'range';
  const preserveOrder = options?.preserveOrder ?? 'ordered';
  const env = (options?.env ?? ({} as TEnv));
  const minThreshold = options?.minElementsThreshold ?? PARALLEL_CONFIG.defaultMinElementsThreshold;
  const fallbackMode: ParallelFallbackMode = options?.fallbackMode ?? 'sequential';

  return new NodeParallelSequence<T, S, TEnv>(
    source,
    [],
    degree,
    partitioning,
    preserveOrder,
    env,
    minThreshold,
    options?.signal,
    fallbackMode,
    NumericPolicy.Native,
  );
}

interface CompiledLocalStage {
  readonly kind: 'where' | 'select';
  readonly fn: (val: unknown, env: Record<string, unknown>) => unknown;
}

class NodeParallelSequence<
  T,
  S,
  TEnv extends Record<string, unknown>,
> implements ParallelSeq<T, S, TEnv> {
  private readonly source: unknown;
  private readonly stages: readonly ParallelStage[];
  private readonly rawFns: readonly { readonly kind: 'where' | 'select'; readonly fn: Function }[];
  private readonly degree: number;
  private readonly partitioning: ParallelPartitioning;
  private readonly preserveOrder: 'ordered' | 'unordered';
  private readonly env: TEnv;
  private readonly minThreshold: number;
  private readonly signal: AbortSignal | undefined;
  private readonly fallbackMode: ParallelFallbackMode;
  private readonly numericPolicy: NumericPolicyValue;

  constructor(
    source: unknown,
    stages: readonly ParallelStage[],
    degree: number,
    partitioning: ParallelPartitioning,
    preserveOrder: 'ordered' | 'unordered',
    env: TEnv,
    minThreshold: number,
    signal: AbortSignal | undefined,
    fallbackMode: ParallelFallbackMode,
    numericPolicy: NumericPolicyValue,
    rawFns: readonly { readonly kind: 'where' | 'select'; readonly fn: Function }[] = [],
  ) {
    this.source = source;
    this.stages = stages;
    this.degree = degree;
    this.partitioning = partitioning;
    this.preserveOrder = preserveOrder;
    this.env = env;
    this.minThreshold = minThreshold;
    this.signal = signal;
    this.fallbackMode = fallbackMode;
    this.numericPolicy = numericPolicy;
    this.rawFns = rawFns;
  }

  private clone<R = T, NextEnv extends Record<string, unknown> = TEnv>(
    overrides: Partial<{
      stages: readonly ParallelStage[];
      rawFns: readonly { readonly kind: 'where' | 'select'; readonly fn: Function }[];
      degree: number;
      env: NextEnv;
      preserveOrder: 'ordered' | 'unordered';
      numericPolicy: NumericPolicyValue;
    }>,
  ): ParallelSeq<R, S, NextEnv> {
    return new NodeParallelSequence<R, S, NextEnv>(
      this.source,
      overrides.stages ?? this.stages,
      overrides.degree ?? this.degree,
      this.partitioning,
      overrides.preserveOrder ?? this.preserveOrder,
      (overrides.env ?? this.env) as NextEnv,
      this.minThreshold,
      this.signal,
      this.fallbackMode,
      overrides.numericPolicy ?? this.numericPolicy,
      overrides.rawFns ?? this.rawFns,
    );
  }

  withDegreeOfParallelism(threads: number): ParallelSeq<T, S, TEnv> {
    return this.clone({ degree: Math.max(1, Math.floor(threads)) });
  }

  withEnv<TNext extends Record<string, unknown>>(env: TNext): ParallelSeq<T, S, TEnv & TNext> {
    return this.clone<T, TEnv & TNext>({ env: Object.assign({}, this.env, env) });
  }

  asOrdered(): ParallelSeq<T, S, TEnv> {
    return this.clone({ preserveOrder: 'ordered' });
  }

  asUnordered(): ParallelSeq<T, S, TEnv> {
    return this.clone({ preserveOrder: 'unordered' });
  }

  numeric(policy: NumericPolicyValue): ParallelSeq<T, S, TEnv> {
    return this.clone({ numericPolicy: policy });
  }

  where(predicate: (item: T, env: Readonly<TEnv>) => boolean): ParallelSeq<T, S, TEnv> {
    const fnSource = safeValidate(predicate);
    return this.clone({
      stages: [...this.stages, { kind: 'where', fnSource }],
      rawFns: [...this.rawFns, { kind: 'where', fn: predicate }],
    });
  }

  select<R>(selector: (item: T, env: Readonly<TEnv>) => R): ParallelSeq<R, S, TEnv> {
    const fnSource = safeValidate(selector);
    return this.clone<R>({
      stages: [...this.stages, { kind: 'select', fnSource }],
      rawFns: [...this.rawFns, { kind: 'select', fn: selector }],
    });
  }

  get $(): Promise<Lower<S, T>> {
    return this.executeAndLower();
  }

  async toArray(): Promise<T[]> {
    const lowered = await this.executeRawItems();
    return lowered;
  }

  async aggregate<TAcc>(
    seedFactory: () => TAcc,
    localUpdate: (acc: TAcc, item: T, env: Readonly<TEnv>) => TAcc,
    combine: (left: TAcc, right: TAcc) => TAcc,
  ): Promise<TAcc> {
    this.signal?.throwIfAborted();
    const items = materializeSourceArray(this.source);
    if (this.shouldRunSequentially(items.length)) {
      let acc = seedFactory();
      for (let i = 0; i < items.length; i++) {
        const res = runLocalStages(items[i], this.rawFns, this.env);
        if (res.keep) {
          acc = localUpdate(acc, res.value as T, this.env);
        }
      }
      return acc;
    }
    const seedSource = safeValidate(seedFactory);
    const updateSource = safeValidate(localUpdate);
    const chunks = splitChunks(items, this.degree, this.partitioning);
    const payloads = chunks.map((chunk) => ({
      type: 'aggregate',
      items: chunk,
      stages: this.stages,
      env: this.env,
      seedSource,
      updateSource,
    }));
    const replies = await executeParallelTasks<{ acc: TAcc }>(payloads, this.degree, this.signal);
    let acc = seedFactory();
    for (let i = 0; i < replies.length; i++) {
      acc = combine(acc, replies[i]!.acc);
    }
    return acc;
  }

  private shouldRunSequentially(length: number): boolean {
    if (this.degree <= 1 || length < this.minThreshold) {
      return true;
    }
    if (!canGenerateCode()) {
      if (this.fallbackMode === 'throw') {
        throw new ParallelUnavailableError(PARALLEL_MESSAGES.codeGenUnavailableThrow);
      }
      if (!warnedFallback && typeof process !== 'undefined' && typeof process.emitWarning === 'function') {
        warnedFallback = true;
        process.emitWarning(PARALLEL_MESSAGES.codeGenUnavailable, {
          code: PARALLEL_CONFIG.warningCodeFallback,
        });
      }
      return true;
    }
    return false;
  }

  private async executeAndLower(): Promise<Lower<S, T>> {
    this.signal?.throwIfAborted();
    const isTyped =
      ArrayBuffer.isView(this.source) &&
      !(this.source instanceof DataView) &&
      !Buffer.isBuffer(this.source) &&
      !(this.source instanceof BigInt64Array) &&
      !(this.source instanceof BigUint64Array);

    if (isTyped) {
      const view = this.source as ArrayBufferView & { readonly length: number; readonly constructor: new (len: number) => ArrayBufferView & { [index: number]: number } };
      if (!this.shouldRunSequentially(view.length)) {
        return await this.executeSharedTyped(view) as unknown as Lower<S, T>;
      }
    }

    const items = await this.executeRawItems();
    const lifted = $(this.source);
    return lowerItemsByShape(items, lifted.shape, this.numericPolicy) as unknown as Lower<S, T>;
  }

  /** Two-pass zero-copy compaction over SharedArrayBuffer (`count-then-write`). */
  private async executeSharedTyped(
    view: ArrayBufferView & { readonly length: number; readonly BYTES_PER_ELEMENT?: number; readonly constructor: { readonly name: string } },
  ): Promise<ArrayBufferView> {
    const ctorName = view.constructor.name;
    const Ctor = view.constructor as unknown as new (sab: SharedArrayBuffer) => ArrayBufferView & {
      readonly BYTES_PER_ELEMENT: number;
      set(src: ArrayBufferView): void;
      slice(): ArrayBufferView;
    };
    const byteLength = view.byteLength;
    const inputSab = view.buffer instanceof SharedArrayBuffer ? view.buffer : new SharedArrayBuffer(byteLength);
    if (!(view.buffer instanceof SharedArrayBuffer)) {
      new Uint8Array(inputSab).set(new Uint8Array(view.buffer, view.byteOffset, byteLength));
    }

    const sliceCount = Math.max(1, Math.min(this.degree, view.length));
    const sliceSize = Math.ceil(view.length / sliceCount);
    const ranges: { start: number; end: number }[] = [];
    for (let s = 0; s < view.length; s += sliceSize) {
      ranges.push({ start: s, end: Math.min(view.length, s + sliceSize) });
    }

    // Pass 1: count matches per range in parallel.
    const countPayloads = ranges.map((r) => ({
      type: 'sab-count',
      ctorName,
      inputSab,
      start: r.start,
      end: r.end,
      stages: this.stages,
      env: this.env,
    }));
    const counts = await executeParallelTasks<{ count: number }>(countPayloads, this.degree, this.signal);

    // Prefix sums on main thread -> zero Atomics.add contention per element.
    const offsets: number[] = [];
    let total = 0;
    for (let i = 0; i < counts.length; i++) {
      offsets.push(total);
      total += counts[i]!.count;
    }

    const bytesPerElem = (view as unknown as { readonly BYTES_PER_ELEMENT: number }).BYTES_PER_ELEMENT;
    const outputSab = new SharedArrayBuffer(total * bytesPerElem);

    // Pass 2: write exact disjoint slices into output SharedArrayBuffer.
    const writePayloads = ranges.map((r, i) => ({
      type: 'sab-write',
      ctorName,
      inputSab,
      outputSab,
      start: r.start,
      end: r.end,
      writeOffset: offsets[i]!,
      stages: this.stages,
      env: this.env,
    }));
    await executeParallelTasks<{ written: number }>(writePayloads, this.degree, this.signal);

    return new Ctor(outputSab).slice();
  }

  private async executeRawItems(): Promise<T[]> {
    const items = materializeSourceArray(this.source);
    if (this.shouldRunSequentially(items.length)) {
      const out: T[] = [];
      for (let i = 0; i < items.length; i++) {
        const res = runLocalStages(items[i], this.rawFns, this.env);
        if (res.keep) {
          out.push(res.value as T);
        }
      }
      return out;
    }
    const chunks = splitChunks(items, this.degree, this.partitioning);
    const payloads = chunks.map((chunk) => ({
      type: 'chunk',
      items: chunk,
      stages: this.stages,
      env: this.env,
    }));
    const replies = await executeParallelTasks<{ items: T[] }>(payloads, this.degree, this.signal);
    const out: T[] = [];
    for (let i = 0; i < replies.length; i++) {
      const chunkOut = replies[i]!.items;
      for (let j = 0; j < chunkOut.length; j++) {
        out.push(chunkOut[j] as T);
      }
    }
    return out;
  }
}

function safeValidate(fn: Function): string {
  try {
    return validateSerializableFn(fn);
  } catch (err) {
    throw new ParallelSerializationError(err instanceof Error ? err.message : String(err));
  }
}

function materializeSourceArray(source: unknown): unknown[] {
  if (Array.isArray(source)) {
    return source;
  }
  const out: unknown[] = [];
  for (const item of $(source) as Iterable<unknown>) {
    out.push(item);
  }
  return out;
}

function runLocalStages(
  initial: unknown,
  rawFns: readonly CompiledLocalStage[] | readonly { readonly kind: 'where' | 'select'; readonly fn: Function }[],
  env: Record<string, unknown>,
): { keep: true; value: unknown } | { keep: false } {
  let val = initial;
  for (let i = 0; i < rawFns.length; i++) {
    const st = rawFns[i]!;
    if (st.kind === 'where') {
      if (!st.fn(val, env)) {
        return { keep: false };
      }
    } else {
      val = st.fn(val, env);
    }
  }
  return { keep: true, value: val };
}

function lowerItemsByShape(
  items: unknown[],
  shape: ShapeDescriptor,
  numericPolicy: NumericPolicyValue,
): unknown {
  const out = $(items).numeric(numericPolicy);
  switch (shape.kind) {
    case ShapeKind.String:
      return out.to(String);
    case ShapeKind.Set:
    case ShapeKind.ReadonlySet:
      return out.to(Set);
    case ShapeKind.Map:
    case ShapeKind.ReadonlyMap:
      return out.to(Map);
    case ShapeKind.Buffer:
      return out.to(Buffer);
    case ShapeKind.Typed:
      return out.to(shape.ctor as ShapeToken);
    default:
      return items;
  }
}

function splitChunks<T>(
  items: readonly T[],
  degree: number,
  partitioning: ParallelPartitioning,
): T[][] {
  const chunks: T[][] = [];
  const size =
    partitioning === 'chunk'
      ? Math.max(1, Math.min(PARALLEL_CONFIG.defaultChunkSize, Math.ceil(items.length / degree)))
      : Math.max(1, Math.ceil(items.length / degree));
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}
