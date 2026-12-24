/**
 * CompositionRoot uniting all core Atoms into the lazy, shape-preserving
 * LinqSequence<T, S> class. Zero Atom-to-Atom dependencies.
 */

import {
  BRIDGE_CONFIG,
  DEFAULT_SHAPES,
  MESSAGES,
  ShapeKind,
  StageKind,
  TextUnit,
} from '../config/linq.config.ts';
import type {
  ArrayShape,
  AsEnumerableOptions,
  ChunkShape,
  Comparer,
  CoreOrderedSeq,
  Domain,
  GroupShape,
  IEqualityComparer,
  IGrouping,
  ILookup,
  IOrderedSeq,
  Lower,
  NumericPolicy,
  PipelineDeps,
  PipelineStage,
  Predicate,
  Selector,
  Seq,
  ShapeDescriptor,
  ShapeOfToken,
  ShapeToken,
  SortKeySpec,
  ToOptions,
} from '../contracts/linq.types.ts';
import { createHashLookup } from './hash-lookup.ts';
import { sortValues } from './ordered-sort.ts';
import { runPipeline } from './pipeline-runner.ts';
import { lowerToShape } from './sequence-sinks.ts';
import { readSource } from './source-dispatcher.ts';
import { optimizeStages } from './stage-optimizer.ts';

const SEQ_BRAND = Symbol('nodelinq.sequence');
const GROUP_KEY = Symbol('nodelinq.groupKey');
const INSPECT_CUSTOM = Symbol.for('nodejs.util.inspect.custom');

function formatInspectItem(value: unknown): string {
  const proc = typeof process !== 'undefined' ? (process as { getBuiltinModule?: (id: string) => unknown }) : undefined;
  const util = proc?.getBuiltinModule?.('node:util') as { inspect?: (v: unknown, opts: { depth: number }) => string } | undefined;
  if (typeof util?.inspect === 'function') {
    return util.inspect(value, { depth: 1 });
  }
  return String(value);
}

const typedDescriptorCache = new Map<Function, ShapeDescriptor>();

/**
 * Determine whether a runtime value is already a LinqSequence instance.
 * Enables O(1) idempotent `.$.$` lifting.
 */
export function isLinqSequence(value: unknown): value is Seq<unknown, unknown> {
  return typeof value === 'object' && value !== null && SEQ_BRAND in value;
}

/**
 * Wrap any supported source collection in a lazy, shape-preserving Seq<T, S>.
 * Returns the existing sequence unchanged when already lifted.
 */
export function createSequence<T, S = ArrayShape>(
  source: unknown,
  options?: AsEnumerableOptions,
): Seq<T, S> {
  if (isLinqSequence(source)) {
    return source as unknown as Seq<T, S>;
  }
  const reader = readSource<T>(source, options);
  return new LinqSequence<T, S>(reader, [], reader.shape, 'standard') as unknown as Seq<T, S>;
}

/**
 * Attach an opt-in domain-transition method (such as .asAsync() or .asParallel())
 * onto LinqSequence.prototype without introducing circular dependencies in @nodelinq/core.
 */
export function defineSequenceMethod(name: string, fn: Function): void {
  Object.defineProperty(LinqSequence.prototype, name, {
    value: fn,
    writable: true,
    enumerable: false,
    configurable: true,
  });
}

/** Remove a previously registered extension method from LinqSequence.prototype. */
export function deleteSequenceMethod(name: string): void {
  Reflect.deleteProperty(LinqSequence.prototype, name);
}

/** Create an empty sequence carrying the default Array shape. */
export function createEmptySequence<T>(): Seq<T, ArrayShape> {
  return createSequence<T, ArrayShape>([]);
}

/** Create a lazy integer sequence covering [start, start + count). */
export function createRangeSequence(start: number, count: number): Seq<number, ArrayShape> {
  if (!Number.isSafeInteger(start)) {
    throw new RangeError(MESSAGES.rangeStartInvalid);
  }
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new RangeError(MESSAGES.rangeCountInvalid);
  }
  if (count > 0 && start > Number.MAX_SAFE_INTEGER - (count - 1)) {
    throw new RangeError(MESSAGES.rangeOverflow);
  }
  const total = count === 0 ? 0 : count;
  const base = start === 0 ? 0 : start;
  const reader = {
    shape: DEFAULT_SHAPES.array,
    singleUseMode: 'reusable' as const,
    tryGetCount: () => total,
    tryGetAt: (index: number) => (index >= 0 && index < total ? base + index : undefined),
    forEachWhile(sink: (item: number) => boolean): void {
      for (let i = 0; i < total; i++) {
        if (!sink(base + i)) {
          return;
        }
      }
    },
    *[Symbol.iterator](): Iterator<number> {
      for (let i = 0; i < total; i++) {
        yield base + i;
      }
    },
  };
  return new LinqSequence<number, ArrayShape>(reader, [], DEFAULT_SHAPES.array, 'standard') as unknown as Seq<number, ArrayShape>;
}

/** Create a lazy sequence yielding the same value count times. */
export function createRepeatSequence<T>(value: T, count: number): Seq<T, ArrayShape> {
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new RangeError(MESSAGES.repeatCountInvalid);
  }
  const total = count === 0 ? 0 : count;
  const reader = {
    shape: DEFAULT_SHAPES.array,
    singleUseMode: 'reusable' as const,
    tryGetCount: () => total,
    tryGetAt: (index: number) => (index >= 0 && index < total ? value : undefined),
    forEachWhile(sink: (item: T) => boolean): void {
      for (let i = 0; i < total; i++) {
        if (!sink(value)) {
          return;
        }
      }
    },
    *[Symbol.iterator](): Iterator<T> {
      for (let i = 0; i < total; i++) {
        yield value;
      }
    },
  };
  return new LinqSequence<T, ArrayShape>(reader, [], DEFAULT_SHAPES.array, 'standard') as unknown as Seq<T, ArrayShape>;
}

type SequenceMode = 'standard' | 'group-map' | 'chunk-array';

const pipelineDeps: PipelineDeps = {
  createLookup: (comparer) => createHashLookup(comparer),
  sortAll: <T>(items: readonly T[], keys: readonly SortKeySpec[]) =>
    sortValues({ mode: 'all', items, keys }) as T[],
  wrapGroup: <K, V>(key: K, values: readonly V[], innerShape: ShapeDescriptor) => {
    const reader = readSource<V>(values);
    const seq = new LinqSequence<V, unknown>(reader, [], innerShape, 'standard');
    Object.defineProperty(seq, 'key', { value: key, enumerable: true, configurable: true });
    Object.defineProperty(seq, GROUP_KEY, { value: key, enumerable: false, configurable: true });
    return seq;
  },
  wrapChunk: <V>(values: readonly V[], innerShape: ShapeDescriptor) => {
    const reader = readSource<V>(values);
    return new LinqSequence<V, unknown>(reader, [], innerShape, 'standard');
  },
};

function resolveTokenShape(target: ShapeToken, options?: AsEnumerableOptions | ToOptions): ShapeDescriptor {
  if (target === Array) {
    return DEFAULT_SHAPES.array;
  }
  if (target === Set) {
    return DEFAULT_SHAPES.set;
  }
  if (target === Map) {
    return DEFAULT_SHAPES.map;
  }
  if (target === String) {
    const unit = options?.unit ?? TextUnit.CodePoint;
    if (unit === TextUnit.CodeUnit) {
      return DEFAULT_SHAPES.stringCodeUnit;
    }
    if (unit === TextUnit.Grapheme) {
      return DEFAULT_SHAPES.stringGrapheme;
    }
    return DEFAULT_SHAPES.stringCodePoint;
  }
  if (target === Iterator) {
    return DEFAULT_SHAPES.iterator;
  }
  if (typeof Buffer !== 'undefined' && target === Buffer) {
    return DEFAULT_SHAPES.buffer;
  }
  if (typeof target === 'function') {
    const cached = typedDescriptorCache.get(target);
    if (cached !== undefined) {
      return cached;
    }
    const desc: ShapeDescriptor = Object.freeze({
      kind: ShapeKind.Typed,
      ctor: target,
      unit: TextUnit.CodePoint,
      readonlyMode: 'mutable',
      ctorName: target.name,
    });
    typedDescriptorCache.set(target, desc);
    return desc;
  }
  throw new TypeError(MESSAGES.invalidTargetToken);
}

/**
 * Core lazy LINQ sequence class with a fixed field layout for stable V8 hidden classes.
 * All intermediate operations append flat PipelineStage records; materialization
 * executes inside a single fused push loop.
 */
class LinqSequence<T, S = ArrayShape> implements CoreOrderedSeq<T, S> {
  readonly [SEQ_BRAND] = true;
  readonly root: ReturnType<typeof readSource<unknown>>;
  readonly stages: readonly PipelineStage[];
  readonly shape: ShapeDescriptor;
  readonly mode: SequenceMode;

  constructor(
    root: ReturnType<typeof readSource<unknown>>,
    stages: readonly PipelineStage[],
    shape: ShapeDescriptor,
    mode: SequenceMode,
  ) {
    this.root = root;
    this.stages = stages;
    this.shape = shape;
    this.mode = mode;
  }

  /** Lower this lazy sequence back into its current shape S. */
  get $(): Lower<S, T> {
    if (this.mode === 'group-map') {
      return this.lowerGroupMap() as Lower<S, T>;
    }
    if (this.mode === 'chunk-array') {
      return this.lowerChunkArray() as Lower<S, T>;
    }
    const exec = runPipeline<T>(this.root, this.stages, pipelineDeps);
    return lowerToShape({
      shape: this.shape,
      policy: exec.numericPolicy,
      knownCount: exec.tryGetCount(),
      forEachWhile: (sink) => exec.forEachWhile(sink as (item: T) => boolean),
      iterate: () => exec.iterate(),
      unwrapNested: (item) => (isLinqSequence(item) ? item.$ : item),
    }) as Lower<S, T>;
  }

  private lowerGroupMap(): Map<unknown, unknown> {
    const exec = runPipeline<IGrouping<unknown, unknown, unknown>>(this.root, this.stages, pipelineDeps);
    const out = new Map<unknown, unknown>();
    exec.forEachWhile((group) => {
      out.set(group.key, group.$);
      return true;
    });
    return out;
  }

  private lowerChunkArray(): unknown[] {
    const exec = runPipeline<Seq<unknown, unknown>>(this.root, this.stages, pipelineDeps);
    const out: unknown[] = [];
    exec.forEachWhile((chunk) => {
      out.push(chunk.$);
      return true;
    });
    return out;
  }

  private next<R>(stage: PipelineStage, mode: SequenceMode = this.mode): Seq<R, S> {
    const nextStages = optimizeStages(this.stages, stage);
    return new LinqSequence<R, S>(this.root, nextStages, this.shape, mode) as unknown as Seq<R, S>;
  }

  asEnumerable(): this {
    return this;
  }

  forEachWhile(sink: (item: T) => boolean): void {
    const exec = runPipeline<T>(this.root, this.stages, pipelineDeps);
    exec.forEachWhile(sink);
  }

  [Symbol.iterator](): Iterator<T> {
    const exec = runPipeline<T>(this.root, this.stages, pipelineDeps);
    return exec.iterate();
  }

  tryGetCount(): number | undefined {
    const exec = runPipeline<T>(this.root, this.stages, pipelineDeps);
    return exec.tryGetCount();
  }

  // --- Category A: element-preserving operators ---

  where<R extends T>(guard: (item: T) => item is R): Seq<R, S>;
  where(predicate: Predicate<T>): Seq<T, S>;
  where(predicate: Predicate<T>): Seq<T, S> {
    if (typeof predicate !== 'function') {
      throw new TypeError(MESSAGES.nullOrUndefinedCallback);
    }
    return this.next<T>({ kind: StageKind.Where, fn: predicate as Predicate<unknown> });
  }

  ofType<R extends T>(guard: (item: T) => item is R): Seq<R, S> {
    if (typeof guard !== 'function') {
      throw new TypeError(MESSAGES.nullOrUndefinedCallback);
    }
    return this.next<R>({ kind: StageKind.Where, fn: guard as Predicate<unknown> });
  }

  skip(count: number): Seq<T, S> {
    if (Number.isNaN(count) || count <= 0) {
      return this as unknown as Seq<T, S>;
    }
    if (count === Infinity) {
      return this.next<T>({ kind: StageKind.Take, count: 0 });
    }
    return this.next<T>({ kind: StageKind.Skip, count: Math.floor(count) });
  }

  take(count: number): Seq<T, S> {
    if (Number.isNaN(count) || count <= 0) {
      return this.next<T>({ kind: StageKind.Take, count: 0 });
    }
    if (count === Infinity) {
      return this as unknown as Seq<T, S>;
    }
    return this.next<T>({ kind: StageKind.Take, count: Math.floor(count) });
  }

  skipWhile(predicate: Predicate<T>): Seq<T, S> {
    return this.next<T>({ kind: StageKind.SkipWhile, fn: predicate as Predicate<unknown> });
  }

  takeWhile(predicate: Predicate<T>): Seq<T, S> {
    return this.next<T>({ kind: StageKind.TakeWhile, fn: predicate as Predicate<unknown> });
  }

  distinct(comparer?: IEqualityComparer<T>): Seq<T, S> {
    return this.next<T>({
      kind: StageKind.Distinct,
      comparer: comparer as IEqualityComparer<unknown> | undefined,
    });
  }

  distinctBy<K>(keySelector: (item: T) => K, comparer?: IEqualityComparer<K>): Seq<T, S> {
    return this.next<T>({
      kind: StageKind.DistinctBy,
      keyFn: keySelector as (item: unknown) => unknown,
      comparer: comparer as IEqualityComparer<unknown> | undefined,
    });
  }

  orderBy<K>(keySelector: (item: T) => K, comparer?: Comparer<K>): IOrderedSeq<T, S> {
    const spec: SortKeySpec = {
      keyFn: keySelector as (item: unknown) => unknown,
      comparer: comparer as Comparer<unknown> | undefined,
      direction: 'asc',
    };
    return this.next<T>({ kind: StageKind.Order, keys: [spec] }) as IOrderedSeq<T, S>;
  }

  orderByDescending<K>(keySelector: (item: T) => K, comparer?: Comparer<K>): IOrderedSeq<T, S> {
    const spec: SortKeySpec = {
      keyFn: keySelector as (item: unknown) => unknown,
      comparer: comparer as Comparer<unknown> | undefined,
      direction: 'desc',
    };
    return this.next<T>({ kind: StageKind.Order, keys: [spec] }) as IOrderedSeq<T, S>;
  }

  thenBy<K>(keySelector: (item: T) => K, comparer?: Comparer<K>): IOrderedSeq<T, S> {
    const spec: SortKeySpec = {
      keyFn: keySelector as (item: unknown) => unknown,
      comparer: comparer as Comparer<unknown> | undefined,
      direction: 'asc',
    };
    return this.next<T>({ kind: StageKind.Order, keys: [spec] }) as IOrderedSeq<T, S>;
  }

  thenByDescending<K>(keySelector: (item: T) => K, comparer?: Comparer<K>): IOrderedSeq<T, S> {
    const spec: SortKeySpec = {
      keyFn: keySelector as (item: unknown) => unknown,
      comparer: comparer as Comparer<unknown> | undefined,
      direction: 'desc',
    };
    return this.next<T>({ kind: StageKind.Order, keys: [spec] }) as IOrderedSeq<T, S>;
  }

  reverse(): Seq<T, S> {
    return this.next<T>({ kind: StageKind.Reverse });
  }

  shuffle(rng: () => number = Math.random): Seq<T, S> {
    return this.next<T>({ kind: StageKind.Shuffle, rng });
  }

  concat(other: Iterable<T>): Seq<T, S> {
    return this.next<T>({ kind: StageKind.Concat, other });
  }

  numeric(policy: NumericPolicy): Seq<T, S> {
    return this.next<T>({ kind: StageKind.Numeric, policy });
  }

  // --- Category B: element-transforming operators ---

  select<R extends Domain<S>>(selector: Selector<T, R>): Seq<R, S> {
    if (typeof selector !== 'function') {
      throw new TypeError(MESSAGES.nullOrUndefinedCallback);
    }
    return this.next<R>({ kind: StageKind.Select, fn: selector as Selector<unknown, unknown> });
  }

  selectMany<R extends Domain<S>>(selector: Selector<T, Iterable<R>>): Seq<R, S> {
    return this.next<R>({
      kind: StageKind.SelectMany,
      fn: selector as Selector<unknown, Iterable<unknown>>,
    });
  }

  let<K extends string, V>(
    key: K,
    selector: (item: T) => V,
    ..._guard: Record<K, V> extends Domain<S> ? [] : [error: 'Shape does not accept object elements; call .as(Array) first']
  ): Seq<T & Record<K, V>, S> {
    return this.next<T & Record<K, V>>({
      kind: StageKind.Let,
      key,
      fn: selector as (item: unknown) => unknown,
    });
  }

  zip<TOther, R extends Domain<S>>(
    other: Iterable<TOther>,
    resultSelector: (a: T, b: TOther) => R,
  ): Seq<R, S> {
    return this.next<R>({
      kind: StageKind.Zip,
      other,
      resultFn: resultSelector as (a: unknown, b: unknown) => unknown,
    });
  }

  index(
    ..._guard: readonly [number, T] extends Domain<S> ? [] : [error: 'Shape does not accept tuple elements; call .as(Array) first']
  ): Seq<readonly [number, T], S> {
    return this.next<readonly [number, T]>({ kind: StageKind.Index });
  }

  join<TInner, TKey, TResult extends Domain<S>>(
    inner: Iterable<TInner>,
    outerKey: (o: T) => TKey,
    innerKey: (i: TInner) => TKey,
    resultSelector: (o: T, i: TInner) => TResult,
    comparer?: IEqualityComparer<TKey>,
  ): Seq<TResult, S> {
    return this.next<TResult>({
      kind: StageKind.Join,
      inner,
      outerKey: outerKey as (o: unknown) => unknown,
      innerKey: innerKey as (i: unknown) => unknown,
      resultFn: resultSelector as (o: unknown, i: unknown) => unknown,
      comparer: comparer as IEqualityComparer<unknown> | undefined,
    });
  }

  leftJoin<TInner, TKey, TResult extends Domain<S>>(
    inner: Iterable<TInner>,
    outerKey: (o: T) => TKey,
    innerKey: (i: TInner) => TKey,
    resultSelector: (o: T, i: TInner | undefined) => TResult,
    comparer?: IEqualityComparer<TKey>,
  ): Seq<TResult, S> {
    return this.next<TResult>({
      kind: StageKind.LeftJoin,
      inner,
      outerKey: outerKey as (o: unknown) => unknown,
      innerKey: innerKey as (i: unknown) => unknown,
      resultFn: resultSelector as (o: unknown, i: unknown | undefined) => unknown,
      comparer: comparer as IEqualityComparer<unknown> | undefined,
    });
  }

  rightJoin<TInner, TKey, TResult extends Domain<S>>(
    inner: Iterable<TInner>,
    outerKey: (o: T) => TKey,
    innerKey: (i: TInner) => TKey,
    resultSelector: (o: T | undefined, i: TInner) => TResult,
    comparer?: IEqualityComparer<TKey>,
  ): Seq<TResult, S> {
    return this.next<TResult>({
      kind: StageKind.RightJoin,
      inner,
      outerKey: outerKey as (o: unknown) => unknown,
      innerKey: innerKey as (i: unknown) => unknown,
      resultFn: resultSelector as (o: unknown | undefined, i: unknown) => unknown,
      comparer: comparer as IEqualityComparer<unknown> | undefined,
    });
  }

  // --- Category C: nested shapes ---

  groupBy<K>(
    keySelector: (item: T) => K,
    comparer?: IEqualityComparer<K>,
  ): Seq<IGrouping<K, T, S>, GroupShape<S>> {
    const nextStages = optimizeStages(this.stages, {
      kind: StageKind.GroupBy,
      keyFn: keySelector as (item: unknown) => unknown,
      innerShape: this.shape,
      comparer: comparer as IEqualityComparer<unknown> | undefined,
    });
    return new LinqSequence(
      this.root,
      nextStages,
      DEFAULT_SHAPES.map,
      'group-map',
    ) as unknown as Seq<IGrouping<K, T, S>, GroupShape<S>>;
  }

  chunk(size: number): Seq<Seq<T, S>, ChunkShape<S>> {
    if (!Number.isSafeInteger(size) || size <= 0) {
      throw new RangeError(MESSAGES.invalidChunkSize);
    }
    const nextStages = optimizeStages(this.stages, {
      kind: StageKind.Chunk,
      size,
      innerShape: this.shape,
    });
    return new LinqSequence(
      this.root,
      nextStages,
      DEFAULT_SHAPES.array,
      'chunk-array',
    ) as unknown as Seq<Seq<T, S>, ChunkShape<S>>;
  }

  // --- Shape transitions ---

  as<Tok extends ShapeToken>(target: Tok, options?: AsEnumerableOptions): Seq<T, ShapeOfToken<Tok>> {
    const nextShape = resolveTokenShape(target, options);
    return new LinqSequence<T, ShapeOfToken<Tok>>(this.root, this.stages, nextShape, 'standard') as unknown as Seq<T, ShapeOfToken<Tok>>;
  }

  to<Tok extends ShapeToken>(target: Tok, options?: ToOptions): Lower<ShapeOfToken<Tok>, T> {
    const targetShape = resolveTokenShape(target, options);
    const exec = runPipeline<T>(this.root, this.stages, pipelineDeps);
    return lowerToShape({
      shape: targetShape,
      policy: exec.numericPolicy,
      options,
      knownCount: exec.tryGetCount(),
      forEachWhile: (sink) => exec.forEachWhile(sink as (item: T) => boolean),
      iterate: () => exec.iterate(),
      unwrapNested: (item) => (isLinqSequence(item) ? item.$ : item),
    }) as unknown as Lower<ShapeOfToken<Tok>, T>;
  }

  // --- Category D & E: scalar and classic materialization terminals ---

  toArray(): T[] {
    const out: T[] = [];
    this.forEachWhile((item) => {
      out.push(item);
      return true;
    });
    return out;
  }

  toSet(comparer?: IEqualityComparer<T>): Set<T> {
    const out = new Set<T>();
    if (comparer === undefined) {
      this.forEachWhile((item) => {
        out.add(item);
        return true;
      });
      return out;
    }
    const seen = createHashLookup<T, true>(comparer);
    this.forEachWhile((item) => {
      if (!seen.has(item)) {
        seen.set(item, true);
        out.add(item);
      }
      return true;
    });
    return out;
  }

  toMap<K, V = T>(keySelector: (item: T) => K, valueSelector?: (item: T) => V): Map<K, V> {
    const out = new Map<K, V>();
    this.forEachWhile((item) => {
      const key = keySelector(item);
      const value = valueSelector ? valueSelector(item) : (item as unknown as V);
      out.set(key, value);
      return true;
    });
    return out;
  }

  toLookup<K, V = T>(
    keySelector: (item: T) => K,
    valueSelector?: (item: T) => V,
    comparer?: IEqualityComparer<K>,
  ): ILookup<K, V> {
    const table = createHashLookup<K, V[]>(comparer);
    let size = 0;
    this.forEachWhile((item) => {
      const key = keySelector(item);
      const value = valueSelector ? valueSelector(item) : (item as unknown as V);
      const list = table.get(key);
      if (list === undefined) {
        table.set(key, [value]);
        size++;
      } else {
        list.push(value);
      }
      return true;
    });
    return {
      get count(): number {
        return size;
      },
      has: (key: K) => table.has(key),
      get: (key: K) => createSequence<V, ArrayShape>(table.get(key) ?? []),
      *[Symbol.iterator](): Iterator<IGrouping<K, V, ArrayShape>> {
        for (const [key, list] of table.entries()) {
          const seq = createSequence<V, ArrayShape>(list);
          Object.defineProperty(seq, 'key', { value: key, enumerable: true, configurable: true });
          yield seq as IGrouping<K, V, ArrayShape>;
        }
      },
    };
  }

  count(predicate?: Predicate<T>): number {
    if (predicate === undefined) {
      const fast = this.tryGetCount();
      if (fast !== undefined) {
        return fast;
      }
    }
    let total = 0;
    let index = 0;
    this.forEachWhile((item) => {
      if (predicate === undefined || predicate(item, index++)) {
        total++;
      }
      return true;
    });
    return total;
  }

  countBy<K>(keySelector: (item: T) => K, comparer?: IEqualityComparer<K>): Map<K, number> {
    const table = createHashLookup<K, number>(comparer);
    this.forEachWhile((item) => {
      const key = keySelector(item);
      table.set(key, (table.get(key) ?? 0) + 1);
      return true;
    });
    const out = new Map<K, number>();
    for (const [k, v] of table.entries()) {
      out.set(k, v);
    }
    return out;
  }

  aggregateBy<K, TAcc>(
    keySelector: (item: T) => K,
    seed: TAcc | ((key: K) => TAcc),
    func: (acc: TAcc, item: T) => TAcc,
    comparer?: IEqualityComparer<K>,
  ): Map<K, TAcc> {
    const table = createHashLookup<K, TAcc>(comparer);
    const seedIsFn = typeof seed === 'function';
    this.forEachWhile((item) => {
      const key = keySelector(item);
      const current = table.has(key)
        ? (table.get(key) as TAcc)
        : seedIsFn
          ? (seed as (k: K) => TAcc)(key)
          : seed;
      table.set(key, func(current, item));
      return true;
    });
    const out = new Map<K, TAcc>();
    for (const [k, v] of table.entries()) {
      out.set(k, v);
    }
    return out;
  }

  private tryFastOrderQuery(mode: 'first' | 'last' | 'at', index = 0): { readonly hit: true; readonly value: T | undefined } | { readonly hit: false } {
    if (this.stages.length === 0) {
      return { hit: false };
    }
    const lastStage = this.stages[this.stages.length - 1] as PipelineStage;
    if (lastStage.kind !== StageKind.Order) {
      return { hit: false };
    }
    const prefix = this.stages.slice(0, -1);
    const exec = runPipeline<T>(this.root, prefix, pipelineDeps);
    const items: T[] = [];
    exec.forEachWhile((item) => {
      items.push(item);
      return true;
    });
    const value = sortValues<T>(
      mode === 'at'
        ? { mode: 'at', items, keys: lastStage.keys, index }
        : { mode, items, keys: lastStage.keys },
    ) as T | undefined;
    return { hit: true, value };
  }

  firstOrDefault(predicate?: Predicate<T>): T | undefined {
    if (predicate === undefined) {
      const fast = this.tryFastOrderQuery('first');
      if (fast.hit) {
        return fast.value;
      }
    }
    let found: T | undefined;
    let index = 0;
    this.forEachWhile((item) => {
      if (predicate === undefined || predicate(item, index++)) {
        found = item;
        return false;
      }
      return true;
    });
    return found;
  }

  first(predicate?: Predicate<T>): T {
    let seen = false;
    let found: T | undefined;
    let index = 0;
    if (predicate === undefined) {
      const fast = this.tryFastOrderQuery('first');
      if (fast.hit) {
        if (fast.value === undefined && this.count() === 0) {
          throw new Error(MESSAGES.emptySequence);
        }
        return fast.value as T;
      }
    }
    this.forEachWhile((item) => {
      if (predicate === undefined || predicate(item, index++)) {
        seen = true;
        found = item;
        return false;
      }
      return true;
    });
    if (!seen) {
      throw new Error(MESSAGES.emptySequence);
    }
    return found as T;
  }

  lastOrDefault(predicate?: Predicate<T>): T | undefined {
    if (predicate === undefined) {
      const fast = this.tryFastOrderQuery('last');
      if (fast.hit) {
        return fast.value;
      }
    }
    let found: T | undefined;
    let index = 0;
    this.forEachWhile((item) => {
      if (predicate === undefined || predicate(item, index++)) {
        found = item;
      }
      return true;
    });
    return found;
  }

  last(predicate?: Predicate<T>): T {
    let seen = false;
    let found: T | undefined;
    let index = 0;
    this.forEachWhile((item) => {
      if (predicate === undefined || predicate(item, index++)) {
        seen = true;
        found = item;
      }
      return true;
    });
    if (!seen) {
      throw new Error(MESSAGES.emptySequence);
    }
    return found as T;
  }

  elementAtOrDefault(index: number): T | undefined {
    if (index < 0 || !Number.isInteger(index)) {
      return undefined;
    }
    if (this.stages.length === 0) {
      const fast = this.root.tryGetAt(index);
      if (fast !== undefined) {
        return fast as T;
      }
    }
    const orderFast = this.tryFastOrderQuery('at', index);
    if (orderFast.hit) {
      return orderFast.value;
    }
    let current = 0;
    let found: T | undefined;
    this.forEachWhile((item) => {
      if (current === index) {
        found = item;
        return false;
      }
      current++;
      return true;
    });
    return found;
  }

  elementAt(index: number): T {
    if (index < 0 || !Number.isInteger(index)) {
      throw new RangeError(MESSAGES.indexOutOfRange);
    }
    let current = 0;
    let found: T | undefined;
    let hit = false;
    this.forEachWhile((item) => {
      if (current === index) {
        found = item;
        hit = true;
        return false;
      }
      current++;
      return true;
    });
    if (!hit) {
      throw new RangeError(MESSAGES.indexOutOfRange);
    }
    return found as T;
  }

  any(predicate?: Predicate<T>): boolean {
    let matched = false;
    let index = 0;
    this.forEachWhile((item) => {
      if (predicate === undefined || predicate(item, index++)) {
        matched = true;
        return false;
      }
      return true;
    });
    return matched;
  }

  all(predicate: Predicate<T>): boolean {
    let ok = true;
    let index = 0;
    this.forEachWhile((item) => {
      if (!predicate(item, index++)) {
        ok = false;
        return false;
      }
      return true;
    });
    return ok;
  }

  contains(value: T, comparer?: IEqualityComparer<T>): boolean {
    let matched = false;
    this.forEachWhile((item) => {
      const eq = comparer ? comparer.equals(item, value) : Object.is(item, value) || item === value;
      if (eq) {
        matched = true;
        return false;
      }
      return true;
    });
    return matched;
  }

  sum(selector?: (item: T) => number): number {
    let total = 0;
    this.forEachWhile((item) => {
      total += selector ? selector(item) : (item as unknown as number);
      return true;
    });
    return total;
  }

  min(selector?: (item: T) => number): number | undefined {
    let best: number | undefined;
    this.forEachWhile((item) => {
      const value = selector ? selector(item) : (item as unknown as number);
      if (Number.isNaN(value)) {
        best = Number.NaN;
        return false;
      }
      if (best === undefined || value < best) {
        best = value;
      }
      return true;
    });
    return best;
  }

  max(selector?: (item: T) => number): number | undefined {
    let best: number | undefined;
    this.forEachWhile((item) => {
      const value = selector ? selector(item) : (item as unknown as number);
      if (Number.isNaN(value)) {
        best = Number.NaN;
        return false;
      }
      if (best === undefined || value > best) {
        best = value;
      }
      return true;
    });
    return best;
  }

  minBy<K>(keySelector: (item: T) => K, comparer?: Comparer<K>): T | undefined {
    let hasBest = false;
    let bestItem: T | undefined;
    let bestKey: K | undefined;
    this.forEachWhile((item) => {
      const key = keySelector(item);
      if (comparer === undefined && typeof key === 'number' && Number.isNaN(key)) {
        bestItem = item;
        bestKey = key;
        return false;
      }
      if (!hasBest) {
        hasBest = true;
        bestItem = item;
        bestKey = key;
      } else {
        const diff = comparer ? comparer(key, bestKey as K) : key < (bestKey as K) ? -1 : key > (bestKey as K) ? 1 : 0;
        if (diff < 0) {
          bestItem = item;
          bestKey = key;
        }
      }
      return true;
    });
    return bestItem;
  }

  maxBy<K>(keySelector: (item: T) => K, comparer?: Comparer<K>): T | undefined {
    let hasBest = false;
    let bestItem: T | undefined;
    let bestKey: K | undefined;
    this.forEachWhile((item) => {
      const key = keySelector(item);
      if (comparer === undefined && typeof key === 'number' && Number.isNaN(key)) {
        bestItem = item;
        bestKey = key;
        return false;
      }
      if (!hasBest) {
        hasBest = true;
        bestItem = item;
        bestKey = key;
      } else {
        const diff = comparer ? comparer(key, bestKey as K) : key < (bestKey as K) ? -1 : key > (bestKey as K) ? 1 : 0;
        if (diff > 0) {
          bestItem = item;
          bestKey = key;
        }
      }
      return true;
    });
    return bestItem;
  }

  reduce<TAcc>(seed: TAcc, reducer: (acc: TAcc, item: T) => TAcc): TAcc {
    let acc = seed;
    this.forEachWhile((item) => {
      acc = reducer(acc, item);
      return true;
    });
    return acc;
  }

  toJSON(): unknown {
    if (this.mode === 'group-map') {
      const entries: [unknown, unknown][] = [];
      for (const [k, v] of this.lowerGroupMap().entries()) {
        entries.push([k, v]);
      }
      return entries;
    }
    if (this.shape.kind === ShapeKind.String) {
      return this.$;
    }
    if (this.shape.kind === ShapeKind.Map || this.shape.kind === ShapeKind.ReadonlyMap) {
      return this.toArray();
    }
    return this.toArray();
  }

  toString(): string {
    return `[Seq<${this.shape.ctorName}>]`;
  }

  [INSPECT_CUSTOM](): string {
    // Never drain a single-use Iterator when logging/inspecting.
    if (this.root.singleUseMode === 'single-use' || this.shape.kind === ShapeKind.Iterator) {
      return `Seq<${this.shape.ctorName}> [lazy, not inspected]`;
    }
    const sample: unknown[] = [];
    let truncated = false;
    this.forEachWhile((item) => {
      if (sample.length >= BRIDGE_CONFIG.inspectSampleLimit) {
        truncated = true;
        return false;
      }
      sample.push(item);
      return true;
    });
    const suffix = truncated ? ', ...' : '';
    const body = sample.map(formatInspectItem).join(', ');
    return `Seq<${this.shape.ctorName}> [${body}${suffix}]`;
  }
}
