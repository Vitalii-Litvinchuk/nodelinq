/**
 * Multi-core ParallelSeq implementation backed by static ESM worker_threads:
 * - Zero-copy SharedArrayBuffer 2-pass compaction (`count-then-write`) for TypedArrays & Buffer,
 *   preserving `byteOffset` / `length` on `subarray()` slices and enforcing `NumericPolicy`.
 * - Range or Chunk postMessage execution for general arrays/iterables.
 * - CSP-safe static module stages (`whereModule` / `selectModule` / `aggregateModule`) with zero `new Function()`.
 * - Isolated fallback compilation so captured outer closures fail consistently on any input size.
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

/** Error raised when a callback cannot be serialized or captures an outer closure. */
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
  private readonly rawFns: readonly { readonly kind: 'where' | 'select'; readonly fn?: Function }[];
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
    rawFns: readonly { readonly kind: 'where' | 'select'; readonly fn?: Function }[] = [],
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
      rawFns: readonly { readonly kind: 'where' | 'select'; readonly fn?: Function }[];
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

  whereModule(moduleUrl: string | URL, exportName: string = 'default'): ParallelSeq<T, S, TEnv> {
    const href = toModuleHref(moduleUrl);
    return this.clone({
      stages: [...this.stages, { kind: 'where', moduleUrl: href, exportName }],
      rawFns: [...this.rawFns, { kind: 'where' }],
    });
  }

  selectModule<R>(moduleUrl: string | URL, exportName: string = 'default'): ParallelSeq<R, S, TEnv> {
    const href = toModuleHref(moduleUrl);
    return this.clone<R>({
      stages: [...this.stages, { kind: 'select', moduleUrl: href, exportName }],
      rawFns: [...this.rawFns, { kind: 'select' }],
    });
  }

  get $(): Promise<Lower<S, T>> {
    return this.executeAndLower();
  }

  async toArray(): Promise<T[]> {
    return this.executeRawItems();
  }

  async aggregate<TAcc>(
    seedFactory: () => TAcc,
    localUpdate: (acc: TAcc, item: T, env: Readonly<TEnv>) => TAcc,
    combine: (left: TAcc, right: TAcc) => TAcc,
  ): Promise<TAcc> {
    this.signal?.throwIfAborted();
    const items = materializeSourceArray(this.source);
    const seedSource = safeValidate(seedFactory);
    const updateSource = safeValidate(localUpdate);

    if (this.shouldRunSequentially(items.length, true)) {
      const compiledStages = await resolveLocalStages(this.stages, this.rawFns);
      const codeGen = canGenerateCode();
      const isoSeed = codeGen ? (new Function(`return (${seedSource})`)() as () => TAcc) : seedFactory;
      const isoUpdate = codeGen
        ? (new Function(`return (${updateSource})`)() as (acc: TAcc, item: T, env: Readonly<TEnv>) => TAcc)
        : localUpdate;
      try {
        let acc = isoSeed();
        for (let i = 0; i < items.length; i++) {
          const res = runLocalStages(items[i], compiledStages, this.env);
          if (res.keep) {
            acc = isoUpdate(acc, res.value as T, this.env);
          }
        }
        return acc;
      } catch (err) {
        if (err instanceof ReferenceError) {
          throw new ParallelSerializationError(PARALLEL_MESSAGES.workerExecutionError(err.message));
        }
        throw err;
      }
    }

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

  async aggregateModule<TAcc>(
    moduleUrl: string | URL,
    seedExport: string,
    updateExport: string,
    combine: (left: TAcc, right: TAcc) => TAcc,
  ): Promise<TAcc> {
    this.signal?.throwIfAborted();
    const href = toModuleHref(moduleUrl);
    const items = materializeSourceArray(this.source);

    if (this.shouldRunSequentially(items.length, false)) {
      const mod = (await import(href)) as Record<string, unknown>;
      const seedFn = mod[seedExport];
      const updateFn = mod[updateExport];
      if (typeof seedFn !== 'function') {
        throw new TypeError(PARALLEL_MESSAGES.invalidModuleExport(href, seedExport));
      }
      if (typeof updateFn !== 'function') {
        throw new TypeError(PARALLEL_MESSAGES.invalidModuleExport(href, updateExport));
      }
      const compiledStages = await resolveLocalStages(this.stages, this.rawFns);
      let acc = (seedFn as () => TAcc)();
      for (let i = 0; i < items.length; i++) {
        const res = runLocalStages(items[i], compiledStages, this.env);
        if (res.keep) {
          acc = (updateFn as (acc: TAcc, item: T, env: Readonly<TEnv>) => TAcc)(acc, res.value as T, this.env);
        }
      }
      return acc;
    }

    const chunks = splitChunks(items, this.degree, this.partitioning);
    const payloads = chunks.map((chunk) => ({
      type: 'aggregate',
      items: chunk,
      stages: this.stages,
      env: this.env,
      seedModuleUrl: href,
      seedExportName: seedExport,
      updateModuleUrl: href,
      updateExportName: updateExport,
    }));
    const replies = await executeParallelTasks<{ acc: TAcc }>(payloads, this.degree, this.signal);
    const mod = (await import(href)) as Record<string, unknown>;
    const seedFn = mod[seedExport] as (() => TAcc) | undefined;
    if (typeof seedFn !== 'function') {
      throw new TypeError(PARALLEL_MESSAGES.invalidModuleExport(href, seedExport));
    }
    let acc = seedFn();
    for (let i = 0; i < replies.length; i++) {
      acc = combine(acc, replies[i]!.acc);
    }
    return acc;
  }

  private usesStringStages(): boolean {
    for (let i = 0; i < this.stages.length; i++) {
      if ('fnSource' in this.stages[i]!) return true;
    }
    return false;
  }

  private shouldRunSequentially(length: number, forceStringCheck: boolean = false): boolean {
    const needsCodeGen = forceStringCheck || this.usesStringStages();
    if (needsCodeGen && !canGenerateCode()) {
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
    if (this.degree <= 1 || length < this.minThreshold) {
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
      const view = this.source as ArrayBufferView & {
        readonly length: number;
        readonly constructor: new (len: number) => ArrayBufferView & { [index: number]: number };
      };
      if (!this.shouldRunSequentially(view.length)) {
        return (await this.executeSharedTyped(view)) as unknown as Lower<S, T>;
      }
    }

    const items = await this.executeRawItems();
    const lifted = $(this.source);
    return lowerItemsByShape(items, lifted.shape, this.numericPolicy) as unknown as Lower<S, T>;
  }

  /**
   * Two-pass compaction over SharedArrayBuffer (`count-then-write`), preserving slice
   * `byteOffset` and `length` on `subarray()` views and applying `NumericPolicy`.
   */
  private async executeSharedTyped(
    view: ArrayBufferView & { readonly length: number; readonly BYTES_PER_ELEMENT?: number; readonly constructor: { readonly name: string } },
  ): Promise<ArrayBufferView> {
    const ctorName = view.constructor.name;
    const Ctor = view.constructor as unknown as new (sab: SharedArrayBuffer) => ArrayBufferView & {
      slice(): ArrayBufferView;
    };
    const byteLength = view.byteLength;
    const alreadyShared = view.buffer instanceof SharedArrayBuffer;
    const inputSab = alreadyShared ? view.buffer : new SharedArrayBuffer(byteLength);
    const inputByteOffset = alreadyShared ? view.byteOffset : 0;
    if (!alreadyShared) {
      new Uint8Array(inputSab).set(new Uint8Array(view.buffer, view.byteOffset, byteLength));
    }

    const sliceCount = Math.max(1, Math.min(this.degree, view.length));
    const sliceSize = Math.ceil(view.length / sliceCount);
    const ranges: { start: number; end: number }[] = [];
    for (let s = 0; s < view.length; s += sliceSize) {
      ranges.push({ start: s, end: Math.min(view.length, s + sliceSize) });
    }

    const countPayloads = ranges.map((r) => ({
      type: 'sab-count',
      ctorName,
      inputSab,
      inputByteOffset,
      inputLength: view.length,
      start: r.start,
      end: r.end,
      stages: this.stages,
      env: this.env,
    }));
    const counts = await executeParallelTasks<{ count: number }>(countPayloads, this.degree, this.signal);

    const offsets: number[] = [];
    let total = 0;
    for (let i = 0; i < counts.length; i++) {
      offsets.push(total);
      total += counts[i]!.count;
    }

    const bytesPerElem = (view as unknown as { readonly BYTES_PER_ELEMENT: number }).BYTES_PER_ELEMENT;
    const outputSab = new SharedArrayBuffer(total * bytesPerElem);

    const writePayloads = ranges.map((r, i) => ({
      type: 'sab-write',
      ctorName,
      inputSab,
      outputSab,
      inputByteOffset,
      inputLength: view.length,
      start: r.start,
      end: r.end,
      writeOffset: offsets[i]!,
      numericPolicy: this.numericPolicy,
      stages: this.stages,
      env: this.env,
    }));
    await executeParallelTasks<{ written: number }>(writePayloads, this.degree, this.signal);

    return new Ctor(outputSab).slice();
  }

  private async executeRawItems(): Promise<T[]> {
    const items = materializeSourceArray(this.source);
    if (this.shouldRunSequentially(items.length)) {
      const compiledStages = await resolveLocalStages(this.stages, this.rawFns);
      const out: T[] = [];
      try {
        for (let i = 0; i < items.length; i++) {
          const res = runLocalStages(items[i], compiledStages, this.env);
          if (res.keep) {
            out.push(res.value as T);
          }
        }
      } catch (err) {
        if (err instanceof ReferenceError) {
          throw new ParallelSerializationError(PARALLEL_MESSAGES.workerExecutionError(err.message));
        }
        throw err;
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

function toModuleHref(moduleUrl: string | URL): string {
  return moduleUrl instanceof URL ? moduleUrl.href : String(moduleUrl);
}

async function resolveLocalStages(
  stages: readonly ParallelStage[],
  rawFns: readonly { readonly kind: 'where' | 'select'; readonly fn?: Function }[],
): Promise<readonly CompiledLocalStage[]> {
  const codeGen = canGenerateCode();
  const out: CompiledLocalStage[] = [];
  for (let i = 0; i < stages.length; i++) {
    const st = stages[i]!;
    if ('moduleUrl' in st) {
      const mod = (await import(st.moduleUrl)) as Record<string, unknown>;
      const exported = mod[st.exportName];
      if (typeof exported !== 'function') {
        throw new TypeError(PARALLEL_MESSAGES.invalidModuleExport(st.moduleUrl, st.exportName));
      }
      out.push({ kind: st.kind, fn: exported as (v: unknown, env: Record<string, unknown>) => unknown });
    } else if (codeGen) {
      const compiled = new Function(`return (${st.fnSource})`)() as (v: unknown, env: Record<string, unknown>) => unknown;
      out.push({ kind: st.kind, fn: compiled });
    } else {
      out.push({
        kind: st.kind,
        fn: rawFns[i]!.fn as (v: unknown, env: Record<string, unknown>) => unknown,
      });
    }
  }
  return out;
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
  compiledStages: readonly CompiledLocalStage[],
  env: Record<string, unknown>,
): { keep: true; value: unknown } | { keep: false } {
  let val = initial;
  for (let i = 0; i < compiledStages.length; i++) {
    const st = compiledStages[i]!;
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
  const out = applyLocalNumericPolicy(items, numericPolicy);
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

function applyLocalNumericPolicy(items: unknown[], numericPolicy: NumericPolicyValue) {
  return $(items).numeric(numericPolicy);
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
