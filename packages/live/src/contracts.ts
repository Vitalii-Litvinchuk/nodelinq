/**
 * Pure TypeScript contracts for @nodelinq/live (zero runtime emissions).
 */

import type { ArrayShape, Seq } from '@nodelinq/core';

/** Discriminant values for atomic collection deltas. */
export type DeltaKindValue = 'insert' | 'update' | 'delete';

/** Sort direction for indexed live queries. */
export type OrderDirection = 'asc' | 'desc';

/** Atomic delta describing a single change to a keyed collection. */
export type CollectionDelta<T, K> =
  | { readonly kind: 'insert'; readonly key: K; readonly next: T }
  | { readonly kind: 'update'; readonly key: K; readonly prev: T; readonly next: T }
  | { readonly kind: 'delete'; readonly key: K; readonly prev: T };

/** Unsubscribe callback returned by .subscribe(). */
export type Unsubscribe = () => void;

/** Callback invoked with a coalesced batch of deltas. */
export type DeltaListener<T, K> = (deltas: readonly CollectionDelta<T, K>[]) => void;

/** Comparator for sort keys. */
export type KeyComparator<S = unknown> = (a: S, b: S) => number;

/** Explicit reactive parameter container (no hidden closure tracking). */
export interface LiveParam<V> {
  get(): V;
  set(next: V): void;
  subscribe(listener: (value: V) => void): Unsubscribe;
}

/** Record mapping parameter names to their runtime values. */
export type ParamsRecord = Record<string, unknown>;

/** Record mapping parameter names to LiveParam handles. */
export type ParamMap = Record<string, LiveParam<unknown>>;

/** Incremental, disposable live query view compatible with useSyncExternalStore & SSE. */
export interface LiveView<R> extends Disposable {
  snapshot(): readonly R[];
  subscribe(listener: (snapshot: readonly R[]) => void): Unsubscribe;
  changes(signal?: AbortSignal): AsyncIterable<readonly R[]>;
  asEnumerable(): Seq<R, ArrayShape>;
  dispose(): void;
}

/** Incremental grouped or aggregated live view backed by ReadonlyMap. */
export interface LiveGroupedView<G, V> extends Disposable {
  snapshot(): ReadonlyMap<G, V>;
  subscribe(listener: (snapshot: ReadonlyMap<G, V>) => void): Unsubscribe;
  dispose(): void;
}

/** Immutable specification of a live query pipeline. */
export interface LiveQuerySpec<T, K, P extends ParamsRecord, R> {
  readonly params: { readonly [N in keyof P]: LiveParam<P[N]> };
  readonly predicate: ((item: T, params: P) => boolean) | undefined;
  readonly sortKeyFn: ((item: T, params: P) => unknown) | undefined;
  readonly sortDirection: OrderDirection;
  readonly sortComparer: KeyComparator<unknown> | undefined;
  readonly offset: number;
  readonly limit: number | undefined;
  readonly selector: ((item: T, params: P) => R) | undefined;
  readonly getKey: (item: T) => K;
}

/** Fluent immutable builder for incremental live queries. */
export interface LiveQueryBuilder<T, K, P extends ParamsRecord = Record<never, never>, R = T> {
  withParam<Name extends string, V>(
    name: Name,
    param: LiveParam<V>,
  ): LiveQueryBuilder<T, K, P & { readonly [Key in Name]: V }, R>;
  where(predicate: (item: T, params: P) => boolean): LiveQueryBuilder<T, K, P, R>;
  orderBy<S>(keySelector: (item: T, params: P) => S, comparer?: KeyComparator<S>): LiveQueryBuilder<T, K, P, R>;
  orderByDescending<S>(keySelector: (item: T, params: P) => S, comparer?: KeyComparator<S>): LiveQueryBuilder<T, K, P, R>;
  skip(count: number): LiveQueryBuilder<T, K, P, R>;
  take(count: number): LiveQueryBuilder<T, K, P, R>;
  select<NextR>(selector: (item: T, params: P) => NextR): LiveQueryBuilder<T, K, P, NextR>;
  build(): LiveView<R>;
  countBy<G>(keySelector: (item: T, params: P) => G): LiveGroupedView<G, number>;
  groupBy<G>(keySelector: (item: T, params: P) => G): LiveGroupedView<G, readonly T[]>;
  aggregateBy<G, A>(
    keySelector: (item: T, params: P) => G,
    seed: A | ((groupKey: G) => A),
    reducer: (acc: A, item: T) => A,
  ): LiveGroupedView<G, A>;
}

/** Explicit keyed collection emitting coalesced deltas for live views. */
export interface LiveCollection<T, K> {
  readonly size: number;
  get(key: K): T | undefined;
  has(key: K): boolean;
  values(): IterableIterator<T>;
  set(item: T): void;
  setMany(items: Iterable<T>): void;
  patch(key: K, partial: Partial<T>): boolean;
  delete(key: K): boolean;
  clear(): void;
  batch(fn: () => void): void;
  live(): LiveQueryBuilder<T, K>;
  subscribe(listener: DeltaListener<T, K>): Unsubscribe;
}
