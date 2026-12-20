/**
 * Pure TypeScript contracts for shape-preserving LINQ pipelines.
 * Zero runtime emissions (compatible with Node.js native type stripping).
 */

/** Union of all supported collection shape discriminants. */
export type ShapeKind =
  | 'array'
  | 'array-ro'
  | 'string'
  | 'set'
  | 'set-ro'
  | 'map'
  | 'map-ro'
  | 'typed'
  | 'buffer'
  | 'iterator';

/** Union of supported string iteration units. */
export type TextUnit = 'code-point' | 'code-unit' | 'grapheme';

/** Union of supported integer conversion policies. */
export type NumericPolicy =
  | 'native'
  | 'truncate'
  | 'round'
  | 'floor'
  | 'ceil'
  | 'clamp'
  | 'throw';

/** Union of flat pipeline stage discriminants. */
export type StageKind =
  | 'where'
  | 'select'
  | 'selectMany'
  | 'let'
  | 'skip'
  | 'take'
  | 'skipWhile'
  | 'takeWhile'
  | 'distinct'
  | 'distinctBy'
  | 'reverse'
  | 'shuffle'
  | 'concat'
  | 'numeric'
  | 'index'
  | 'zip'
  | 'join'
  | 'leftJoin'
  | 'rightJoin'
  | 'groupBy'
  | 'chunk'
  | 'order';

/** Union of bridge conflict handling policies. */
export type ConflictPolicy = 'warn' | 'throw';

/** Predicate callback receiving the current element and its zero-based index. */
export type Predicate<T> = (item: T, index: number) => boolean;

/** Projection callback receiving the current element and its zero-based index. */
export type Selector<T, R> = (item: T, index: number) => R;

/** Ordering comparator returning negative, zero, or positive values. */
export type Comparer<T> = (a: T, b: T) => number;

/** Value-equality contract analogous to .NET IEqualityComparer<T>. */
export interface IEqualityComparer<T> {
  equals(a: T, b: T): boolean;
  hashCode(value: T): number;
}

/** Union of all built-in JavaScript TypedArray views. */
export type AnyTypedArray =
  | Int8Array
  | Uint8Array
  | Uint8ClampedArray
  | Int16Array
  | Uint16Array
  | Int32Array
  | Uint32Array
  | Float16Array
  | Float32Array
  | Float64Array
  | BigInt64Array
  | BigUint64Array;

/** Union of integer TypedArray views plus Node.js Buffer (lossy warning eligible). */
export type IntegerTypedArray =
  | Int8Array
  | Uint8Array
  | Uint8ClampedArray
  | Int16Array
  | Uint16Array
  | Int32Array
  | Uint32Array;

/** Union of 64-bit BigInt TypedArray views. */
export type BigIntTypedArray = BigInt64Array | BigUint64Array;

/** Runtime shape descriptor with a fixed property layout for stable V8 hidden classes. */
export interface ShapeDescriptor {
  readonly kind: ShapeKind;
  readonly ctor: Function;
  readonly unit: TextUnit;
  readonly readonlyMode: 'mutable' | 'readonly';
  readonly ctorName: string;
}

/** Type-level shape tag for ReadonlyArray (base of ArrayShape). */
export interface ReadonlyArrayShape {
  readonly kind: 'array-ro' | 'array';
}

/** Type-level shape tag for mutable Array. */
export interface ArrayShape extends ReadonlyArrayShape {
  readonly kind: 'array';
}

/** Type-level shape tag for String. */
export interface StringShape {
  readonly kind: 'string';
}

/** Type-level shape tag for ReadonlySet (base of SetShape). */
export interface ReadonlySetShape {
  readonly kind: 'set-ro' | 'set';
}

/** Type-level shape tag for mutable Set. */
export interface SetShape extends ReadonlySetShape {
  readonly kind: 'set';
}

/** Type-level shape tag for ReadonlyMap (base of MapShape). */
export interface ReadonlyMapShape {
  readonly kind: 'map-ro' | 'map';
}

/** Type-level shape tag for mutable Map. */
export interface MapShape extends ReadonlyMapShape {
  readonly kind: 'map';
}

/** Type-level shape tag for TypedArray views (unconstrained phantom tag to prevent TS2589 recursion). */
export interface TypedShape<A> {
  readonly kind: 'typed';
  readonly __tag: () => A;
}

/** Nominal shape tag for floating-point TypedArray views (Domain = number, zero TS2589 recursion). */
export interface FloatTypedShape<A> {
  readonly kind: 'typed-float';
  readonly __tag: () => A;
}

/** Nominal shape tag for BigInt TypedArray views (Domain = bigint, zero TS2589 recursion). */
export interface BigIntTypedShape<A> {
  readonly kind: 'typed-bigint';
  readonly __tag: () => A;
}

/** Type-level shape tag for Node.js Buffer. */
export interface BufferShape {
  readonly kind: 'buffer';
}

/** Type-level shape tag for lazy single-use Iterator. */
export interface IteratorShape {
  readonly kind: 'iterator';
}

/** Nested shape tag emitted by groupBy: lowers to Map<K, Lower<InnerShape, T>>. */
export interface GroupShape<InnerShape> {
  readonly kind: 'group';
  readonly inner: InnerShape;
}

/** Nested shape tag emitted by chunk: lowers to Lower<InnerShape, T>[]. */
export interface ChunkShape<InnerShape> {
  readonly kind: 'chunk';
  readonly inner: InnerShape;
}

/** Type-level shape tag for integer TypedArray / Buffer views (always Domain = number). */
export interface IntegerTypedShape {
  readonly kind: 'typed-int';
}

/** Allowed element type domain for a given shape (non-recursive nominal dispatch). */
export type Domain<S> =
  S extends StringShape ? string :
  S extends IntegerTypedShape ? number :
  S extends { readonly kind: 'typed-float' } ? number :
  S extends { readonly kind: 'typed-bigint' } ? bigint :
  S extends BufferShape ? number :
  S extends MapShape ? readonly [unknown, unknown] :
  S extends ReadonlyMapShape ? readonly [unknown, unknown] :
  S extends { readonly kind: 'typed' } ? number :
  unknown;

/** Maps a shape tag and element type back to its concrete collection type. */
export type Lower<S, T> =
  S extends ArrayShape ? T[] :
  S extends ReadonlyArrayShape ? readonly T[] :
  S extends StringShape ? string :
  S extends SetShape ? Set<T> :
  S extends ReadonlySetShape ? ReadonlySet<T> :
  S extends MapShape ? (T extends readonly [infer K, infer V] ? Map<K, V> : Map<unknown, unknown>) :
  S extends ReadonlyMapShape ? (T extends readonly [infer K, infer V] ? ReadonlyMap<K, V> : ReadonlyMap<unknown, unknown>) :
  S extends BufferShape ? Buffer :
  S extends IntegerTypedShape ? IntegerTypedArray :
  S extends FloatTypedShape<infer A> ? A :
  S extends BigIntTypedShape<infer A> ? A :
  S extends TypedShape<infer A> ? A :
  S extends IteratorShape ? IteratorObject<T, undefined, unknown> :
  S extends GroupShape<infer Inner> ? (T extends IGrouping<infer K, infer V, Inner> ? Map<K, Lower<Inner, V>> : Map<unknown, unknown>) :
  S extends ChunkShape<infer Inner> ? (T extends Seq<infer V, Inner> ? Lower<Inner, V>[] : unknown[]) :
  T[];

/** Accepted constructor tokens for .as(Target) and .to(Target). */
export type ShapeToken =
  | ArrayConstructor
  | SetConstructor
  | MapConstructor
  | StringConstructor
  | IteratorConstructor
  | typeof Buffer
  | { new (length: number): AnyTypedArray; readonly name: string };

/** Maps a constructor token to its corresponding type-level shape tag (zero recursion). */
export type ShapeOfToken<Tok> =
  Tok extends ArrayConstructor ? ArrayShape :
  Tok extends StringConstructor ? StringShape :
  Tok extends SetConstructor ? SetShape :
  Tok extends MapConstructor ? MapShape :
  Tok extends IteratorConstructor ? IteratorShape :
  Tok extends typeof Buffer ? BufferShape :
  Tok extends BigInt64ArrayConstructor ? BigIntTypedShape<BigInt64Array<ArrayBuffer>> :
  Tok extends BigUint64ArrayConstructor ? BigIntTypedShape<BigUint64Array<ArrayBuffer>> :
  Tok extends Float16ArrayConstructor ? FloatTypedShape<Float16Array<ArrayBuffer>> :
  Tok extends Float32ArrayConstructor ? FloatTypedShape<Float32Array<ArrayBuffer>> :
  Tok extends Float64ArrayConstructor ? FloatTypedShape<Float64Array<ArrayBuffer>> :
  Tok extends new (length: number) => infer A ? TypedShape<A> :
  ArrayShape;

/** Maps a source collection type to its corresponding shape tag when lifting. */
export type ShapeOfSource<TSource> =
  TSource extends string ? StringShape :
  TSource extends Buffer ? BufferShape :
  TSource extends BigInt64Array<infer AB> ? BigIntTypedShape<BigInt64Array<AB>> :
  TSource extends BigUint64Array<infer AB> ? BigIntTypedShape<BigUint64Array<AB>> :
  TSource extends Float16Array<infer AB> ? FloatTypedShape<Float16Array<AB>> :
  TSource extends Float32Array<infer AB> ? FloatTypedShape<Float32Array<AB>> :
  TSource extends Float64Array<infer AB> ? FloatTypedShape<Float64Array<AB>> :
  TSource extends AnyTypedArray ? TypedShape<TSource> :
  TSource extends Map<infer _K, infer _V> ? MapShape :
  TSource extends ReadonlyMap<infer _K, infer _V> ? ReadonlyMapShape :
  TSource extends Set<infer _T> ? SetShape :
  TSource extends ReadonlySet<infer _T> ? ReadonlySetShape :
  TSource extends Array<infer _T> ? ArrayShape :
  TSource extends ReadonlyArray<infer _T> ? ReadonlyArrayShape :
  TSource extends Iterator<infer _T> ? IteratorShape :
  ArrayShape;

/** Options accepted by .to(Target, options). */
export interface ToOptions {
  readonly shared?: 'shared' | 'local';
  readonly unit?: TextUnit;
  readonly strictFloat?: 'warn' | 'ignore';
}

/** Options accepted by asEnumerable(options). */
export interface AsEnumerableOptions {
  readonly unit?: TextUnit;
}

/** Single sort key specification used by orderBy/thenBy. */
export interface SortKeySpec {
  readonly keyFn: (item: unknown) => unknown;
  readonly comparer: Comparer<unknown> | undefined;
  readonly direction: 'asc' | 'desc';
}

/** Flat, immutable stage descriptor stored inside a lazy LINQ pipeline. */
export type PipelineStage =
  | { readonly kind: 'where'; readonly fn: Predicate<unknown> }
  | { readonly kind: 'select'; readonly fn: Selector<unknown, unknown> }
  | { readonly kind: 'selectMany'; readonly fn: Selector<unknown, Iterable<unknown>> }
  | { readonly kind: 'let'; readonly key: string; readonly fn: (item: unknown) => unknown }
  | { readonly kind: 'skip'; readonly count: number }
  | { readonly kind: 'take'; readonly count: number }
  | { readonly kind: 'skipWhile'; readonly fn: Predicate<unknown> }
  | { readonly kind: 'takeWhile'; readonly fn: Predicate<unknown> }
  | { readonly kind: 'distinct'; readonly comparer: IEqualityComparer<unknown> | undefined }
  | { readonly kind: 'distinctBy'; readonly keyFn: (item: unknown) => unknown; readonly comparer: IEqualityComparer<unknown> | undefined }
  | { readonly kind: 'reverse' }
  | { readonly kind: 'shuffle'; readonly rng: () => number }
  | { readonly kind: 'concat'; readonly other: Iterable<unknown> }
  | { readonly kind: 'numeric'; readonly policy: NumericPolicy }
  | { readonly kind: 'index' }
  | { readonly kind: 'zip'; readonly other: Iterable<unknown>; readonly resultFn: (a: unknown, b: unknown) => unknown }
  | {
      readonly kind: 'join';
      readonly inner: Iterable<unknown>;
      readonly outerKey: (o: unknown) => unknown;
      readonly innerKey: (i: unknown) => unknown;
      readonly resultFn: (o: unknown, i: unknown) => unknown;
      readonly comparer: IEqualityComparer<unknown> | undefined;
    }
  | {
      readonly kind: 'leftJoin';
      readonly inner: Iterable<unknown>;
      readonly outerKey: (o: unknown) => unknown;
      readonly innerKey: (i: unknown) => unknown;
      readonly resultFn: (o: unknown, i: unknown | undefined) => unknown;
      readonly comparer: IEqualityComparer<unknown> | undefined;
    }
  | {
      readonly kind: 'rightJoin';
      readonly inner: Iterable<unknown>;
      readonly outerKey: (o: unknown) => unknown;
      readonly innerKey: (i: unknown) => unknown;
      readonly resultFn: (o: unknown | undefined, i: unknown) => unknown;
      readonly comparer: IEqualityComparer<unknown> | undefined;
    }
  | { readonly kind: 'groupBy'; readonly keyFn: (item: unknown) => unknown; readonly innerShape: ShapeDescriptor; readonly comparer: IEqualityComparer<unknown> | undefined }
  | { readonly kind: 'chunk'; readonly size: number; readonly innerShape: ShapeDescriptor }
  | { readonly kind: 'order'; readonly keys: readonly SortKeySpec[] };

/** Low-level source reader combining push iteration, pull iteration, and O(1) metadata. */
export interface SourceReader<T> extends Iterable<T> {
  readonly shape: ShapeDescriptor;
  readonly singleUseMode: 'reusable' | 'single-use';
  tryGetCount(): number | undefined;
  tryGetAt(index: number): T | undefined;
  forEachWhile(sink: (item: T) => boolean): void;
}

/** Base hybrid enumerable contract exposing pull Iterable and push forEachWhile. */
export interface IEnumerable<T> extends Iterable<T> {
  readonly shape: ShapeDescriptor;
  forEachWhile(sink: (item: T) => boolean): void;
  tryGetCount(): number | undefined;
  asEnumerable(): this;
  toArray(): T[];
  toSet(comparer?: IEqualityComparer<T>): Set<T>;
  toMap<K, V = T>(keySelector: (item: T) => K, valueSelector?: (item: T) => V): Map<K, V>;
  toLookup<K, V = T>(
    keySelector: (item: T) => K,
    valueSelector?: (item: T) => V,
    comparer?: IEqualityComparer<K>,
  ): ILookup<K, V>;
  count(predicate?: Predicate<T>): number;
  countBy<K>(keySelector: (item: T) => K, comparer?: IEqualityComparer<K>): Map<K, number>;
  aggregateBy<K, TAcc>(
    keySelector: (item: T) => K,
    seed: TAcc | ((key: K) => TAcc),
    func: (acc: TAcc, item: T) => TAcc,
    comparer?: IEqualityComparer<K>,
  ): Map<K, TAcc>;
  first(predicate?: Predicate<T>): T;
  firstOrDefault(predicate?: Predicate<T>): T | undefined;
  last(predicate?: Predicate<T>): T;
  lastOrDefault(predicate?: Predicate<T>): T | undefined;
  elementAt(index: number): T;
  elementAtOrDefault(index: number): T | undefined;
  any(predicate?: Predicate<T>): boolean;
  all(predicate: Predicate<T>): boolean;
  contains(value: T, comparer?: IEqualityComparer<T>): boolean;
  sum(selector?: (item: T) => number): number;
  min(selector?: (item: T) => number): number | undefined;
  max(selector?: (item: T) => number): number | undefined;
  minBy<K>(keySelector: (item: T) => K, comparer?: Comparer<K>): T | undefined;
  maxBy<K>(keySelector: (item: T) => K, comparer?: Comparer<K>): T | undefined;
  reduce<TAcc>(seed: TAcc, reducer: (acc: TAcc, item: T) => TAcc): TAcc;
  toJSON(): unknown;
}

/** Grouping sequence emitted by groupBy with an attached key and preserved inner shape. */
export interface IGrouping<TKey, TElement, S = ArrayShape> extends Seq<TElement, S> {
  readonly key: TKey;
}

/** Lookup dictionary mapping keys to sequences of matching values. */
export interface ILookup<TKey, TElement> extends Iterable<IGrouping<TKey, TElement, ArrayShape>> {
  readonly count: number;
  has(key: TKey): boolean;
  get(key: TKey): Seq<TElement, ArrayShape>;
}

/**
 * Internal core contract for shape-preserving lazy LINQ sequences.
 * Implemented directly by LinqSequence so consumer module augmentations
 * on `Seq<T, S>` (e.g. `.asAsync()`, `.asParallel()`) never break core compilation.
 */
export interface CoreSeq<T, S = ArrayShape> extends IEnumerable<T> {
  /** Lower this lazy pipeline back into the current shape S without calling toArray(). */
  readonly $: Lower<S, T>;
  /** Category A: element-preserving operators. */
  where(predicate: Predicate<T>): Seq<T, S>;
  where<R extends T>(guard: (item: T) => item is R): Seq<R, S>;
  ofType<R extends T>(guard: (item: T) => item is R): Seq<R, S>;
  skip(count: number): Seq<T, S>;
  take(count: number): Seq<T, S>;
  skipWhile(predicate: Predicate<T>): Seq<T, S>;
  takeWhile(predicate: Predicate<T>): Seq<T, S>;
  distinct(comparer?: IEqualityComparer<T>): Seq<T, S>;
  distinctBy<K>(keySelector: (item: T) => K, comparer?: IEqualityComparer<K>): Seq<T, S>;
  orderBy<K>(keySelector: (item: T) => K, comparer?: Comparer<K>): IOrderedSeq<T, S>;
  orderByDescending<K>(keySelector: (item: T) => K, comparer?: Comparer<K>): IOrderedSeq<T, S>;
  reverse(): Seq<T, S>;
  shuffle(rng?: () => number): Seq<T, S>;
  concat(other: Iterable<T>): Seq<T, S>;
  /** Explicit numeric conversion policy for integer shapes (silences lossy warnings). */
  numeric(policy: NumericPolicy): Seq<T, S>;
  /** Category B: element-transforming operators constrained to Domain<S>. */
  select<R extends Domain<S>>(selector: Selector<T, R>): Seq<R, S>;
  selectMany<R extends Domain<S>>(selector: Selector<T, Iterable<R>>): Seq<R, S>;
  let<K extends string, V>(
    key: K,
    selector: (item: T) => V,
    ...guard: Record<K, V> extends Domain<S> ? [] : [error: 'Shape does not accept object elements; call .as(Array) first']
  ): Seq<T & Record<K, V>, S>;
  zip<TOther, R extends Domain<S>>(other: Iterable<TOther>, resultSelector: (a: T, b: TOther) => R): Seq<R, S>;
  index(
    ...guard: readonly [number, T] extends Domain<S> ? [] : [error: 'Shape does not accept tuple elements; call .as(Array) first']
  ): Seq<readonly [number, T], S>;
  join<TInner, TKey, TResult extends Domain<S>>(
    inner: Iterable<TInner>,
    outerKey: (o: T) => TKey,
    innerKey: (i: TInner) => TKey,
    resultSelector: (o: T, i: TInner) => TResult,
    comparer?: IEqualityComparer<TKey>,
  ): Seq<TResult, S>;
  leftJoin<TInner, TKey, TResult extends Domain<S>>(
    inner: Iterable<TInner>,
    outerKey: (o: T) => TKey,
    innerKey: (i: TInner) => TKey,
    resultSelector: (o: T, i: TInner | undefined) => TResult,
    comparer?: IEqualityComparer<TKey>,
  ): Seq<TResult, S>;
  rightJoin<TInner, TKey, TResult extends Domain<S>>(
    inner: Iterable<TInner>,
    outerKey: (o: T) => TKey,
    innerKey: (i: TInner) => TKey,
    resultSelector: (o: T | undefined, i: TInner) => TResult,
    comparer?: IEqualityComparer<TKey>,
  ): Seq<TResult, S>;
  /** Category C: nested-shape operators. */
  groupBy<K>(keySelector: (item: T) => K, comparer?: IEqualityComparer<K>): Seq<IGrouping<K, T, S>, GroupShape<S>>;
  chunk(size: number): Seq<Seq<T, S>, ChunkShape<S>>;
  /** Lazily change the target shape without materializing. */
  as<Tok extends ShapeToken>(target: Tok, options?: AsEnumerableOptions): Seq<T, ShapeOfToken<Tok>>;
  /** Materialize directly into a different target shape. */
  to<Tok extends ShapeToken>(target: Tok, options?: ToOptions): Lower<ShapeOfToken<Tok>, T>;
}

/** Public extensible shape-preserving lazy LINQ sequence. */
export interface Seq<T, S = ArrayShape> extends CoreSeq<T, S> {}

/** Internal ordered sequence contract implemented directly by LinqSequence. */
export interface CoreOrderedSeq<T, S = ArrayShape> extends CoreSeq<T, S> {
  thenBy<K>(keySelector: (item: T) => K, comparer?: Comparer<K>): IOrderedSeq<T, S>;
  thenByDescending<K>(keySelector: (item: T) => K, comparer?: Comparer<K>): IOrderedSeq<T, S>;
}

/**
 * Specialized hover-warning view for integer TypedArray and Buffer shapes.
 * @remarks Lossy: fractional values are truncated and out-of-range numbers wrap modulo type range.
 */
export interface IntegerTypedSeq<T, A extends IntegerTypedArray> extends Seq<T, IntegerTypedShape> {
  /**
   * ⚠ Lossy: fractional values are truncated and overflows wrap modulo target range.
   * Use `.numeric('truncate' | 'round' | 'floor' | 'ceil' | 'clamp' | 'throw')` to state intent explicitly.
   */
  readonly $: A;
  /**
   * ⚠ Lossy if projection yields non-integer or out-of-range numbers.
   * Add `.numeric(...)` to state your conversion policy explicitly.
   */
  select<R extends number>(selector: Selector<T, R>): IntegerTypedSeq<R, A>;
}

/** Ordered sequence supporting secondary sort keys via thenBy / thenByDescending. */
export interface IOrderedSeq<T, S = ArrayShape> extends Seq<T, S> {
  thenBy<K>(keySelector: (item: T) => K, comparer?: Comparer<K>): IOrderedSeq<T, S>;
  thenByDescending<K>(keySelector: (item: T) => K, comparer?: Comparer<K>): IOrderedSeq<T, S>;
}

/** Options accepted by installBridge(). */
export interface BridgeInstallOptions {
  readonly onConflict?: ConflictPolicy;
  readonly operatorName?: string;
  readonly targets?: readonly object[];
  readonly lift?: (source: unknown, options?: AsEnumerableOptions) => unknown;
}

/** Record describing a single skipped conflicting property during bridge install. */
export interface BridgeConflict {
  readonly prototypeName: string;
  readonly propertyName: string;
}

/** Report returned by installBridge(). */
export interface BridgeInstallReport {
  readonly version: string;
  readonly operatorName: string;
  readonly installedOn: readonly string[];
  readonly conflicts: readonly BridgeConflict[];
  readonly alreadyInstalled: 'yes' | 'no';
}

/** Unified dictionary contract shared by distinct, join, groupBy, and countBy. */
export interface KeyLookup<K, V> {
  has(key: K): boolean;
  get(key: K): V | undefined;
  set(key: K, value: V): void;
  entries(): Iterable<readonly [K, V]>;
}

/** Request mode determining which ordering algorithm sortValues executes. */
export type SortRequest<T> =
  | { readonly mode: 'all'; readonly items: readonly T[]; readonly keys: readonly SortKeySpec[] }
  | { readonly mode: 'first'; readonly items: readonly T[]; readonly keys: readonly SortKeySpec[] }
  | { readonly mode: 'last'; readonly items: readonly T[]; readonly keys: readonly SortKeySpec[] }
  | { readonly mode: 'at'; readonly items: readonly T[]; readonly keys: readonly SortKeySpec[]; readonly index: number };

/** Injected helpers keeping pipeline-runner decoupled from peer Atoms. */
export interface PipelineDeps {
  createLookup<K, V>(comparer?: IEqualityComparer<K>): KeyLookup<K, V>;
  sortAll<T>(items: readonly T[], keys: readonly SortKeySpec[]): T[];
  wrapGroup<K, V>(key: K, values: readonly V[], innerShape: ShapeDescriptor): unknown;
  wrapChunk<V>(values: readonly V[], innerShape: ShapeDescriptor): unknown;
}

/** Result returned by runPipeline for a given source and stage list. */
export interface PipelineExecution<T> {
  readonly numericPolicy: NumericPolicy;
  tryGetCount(): number | undefined;
  forEachWhile(sink: (item: T) => boolean): void;
  iterate(): Iterator<T>;
}

/** Input passed to lowerToShape by the CompositionRoot. */
export interface LowerRequest {
  readonly shape: ShapeDescriptor;
  readonly policy: NumericPolicy;
  readonly options?: ToOptions;
  readonly knownCount: number | undefined;
  forEachWhile(sink: (item: unknown) => boolean): void;
  iterate(): Iterator<unknown>;
  unwrapNested(item: unknown): unknown;
}
