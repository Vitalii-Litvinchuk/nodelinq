/**
 * Composition root implementing LiveCollection, LiveParam, LiveQueryBuilder,
 * and incremental grouped/aggregated live views.
 */

import { DeltaKind, LIVE_MESSAGES, OrderDir } from './config.ts';
import type {
  CollectionDelta,
  DeltaListener,
  KeyComparator,
  LiveCollection,
  LiveGroupedView,
  LiveParam,
  LiveQueryBuilder,
  LiveQuerySpec,
  LiveView,
  ParamsRecord,
  Unsubscribe,
} from './contracts.ts';
import { coalesceDeltas } from './delta-coalescer.ts';
import { createLiveViewEngine } from './live-view-engine.ts';

class LiveParamImpl<V> implements LiveParam<V> {
  private value: V;
  private readonly listeners = new Set<(val: V) => void>();

  constructor(initial: V) {
    this.value = initial;
  }

  get(): V {
    return this.value;
  }

  set(next: V): void {
    if (Object.is(this.value, next)) {
      return;
    }
    this.value = next;
    for (const listener of this.listeners) {
      listener(next);
    }
  }

  subscribe(listener: (val: V) => void): Unsubscribe {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

class LiveCollectionImpl<T, K> implements LiveCollection<T, K> {
  private readonly items = new Map<K, T>();
  private readonly listeners = new Set<DeltaListener<T, K>>();
  private readonly getKey: (item: T) => K;
  private batchDepth = 0;
  private pendingDeltas: CollectionDelta<T, K>[] = [];

  constructor(getKey: (item: T) => K) {
    if (typeof getKey !== 'function') {
      throw new TypeError(LIVE_MESSAGES.invalidKeyFn);
    }
    this.getKey = getKey;
  }

  get size(): number {
    return this.items.size;
  }

  get(key: K): T | undefined {
    return this.items.get(key);
  }

  has(key: K): boolean {
    return this.items.has(key);
  }

  values(): IterableIterator<T> {
    return this.items.values();
  }

  private emit(delta: CollectionDelta<T, K>): void {
    if (this.batchDepth > 0) {
      this.pendingDeltas.push(delta);
      return;
    }
    const batch = [delta];
    for (const listener of this.listeners) {
      listener(batch);
    }
  }

  set(item: T): void {
    const key = this.getKey(item);
    const prev = this.items.get(key);
    const existed = this.items.has(key);
    this.items.set(key, item);
    if (existed) {
      this.emit({ kind: DeltaKind.Update, key, prev: prev as T, next: item });
    } else {
      this.emit({ kind: DeltaKind.Insert, key, next: item });
    }
  }

  setMany(items: Iterable<T>): void {
    this.batch(() => {
      for (const item of items) {
        this.set(item);
      }
    });
  }

  patch(key: K, partial: Partial<T>): boolean {
    const prev = this.items.get(key);
    if (prev === undefined) {
      return false;
    }
    const next = Object.assign({}, prev, partial) as T;
    this.items.set(key, next);
    this.emit({ kind: DeltaKind.Update, key, prev, next });
    return true;
  }

  delete(key: K): boolean {
    if (!this.items.has(key)) {
      return false;
    }
    const prev = this.items.get(key) as T;
    this.items.delete(key);
    this.emit({ kind: DeltaKind.Delete, key, prev });
    return true;
  }

  clear(): void {
    if (this.items.size === 0) {
      return;
    }
    this.batch(() => {
      for (const [key, prev] of this.items.entries()) {
        this.emit({ kind: DeltaKind.Delete, key, prev });
      }
      this.items.clear();
    });
  }

  batch(fn: () => void): void {
    this.batchDepth++;
    try {
      fn();
    } finally {
      this.batchDepth--;
      if (this.batchDepth === 0 && this.pendingDeltas.length > 0) {
        const coalesced = coalesceDeltas(this.pendingDeltas);
        this.pendingDeltas = [];
        if (coalesced.length > 0) {
          for (const listener of this.listeners) {
            listener(coalesced);
          }
        }
      }
    }
  }

  subscribe(listener: DeltaListener<T, K>): Unsubscribe {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  live(): LiveQueryBuilder<T, K> {
    return new LiveQueryBuilderImpl<T, K, Record<never, never>, T>(this, {
      params: {},
      predicate: undefined,
      sortKeyFn: undefined,
      sortDirection: OrderDir.Asc,
      sortComparer: undefined,
      offset: 0,
      limit: undefined,
      selector: undefined,
      getKey: this.getKey,
    });
  }
}

function createGroupedLiveView<T, K, P extends ParamsRecord, G, V>(
  collection: LiveCollection<T, K>,
  spec: LiveQuerySpec<T, K, P, unknown>,
  keySelector: (item: T, params: P) => G,
  computeGroup: (items: readonly T[], groupKey: G) => V,
): LiveGroupedView<G, V> {
  let snapshotMap: ReadonlyMap<G, V> = new Map<G, V>();
  const listeners = new Set<(snap: ReadonlyMap<G, V>) => void>();
  let disposed = false;

  const rebuild = (): void => {
    if (disposed) {
      return;
    }
    const paramsObj: Record<string, unknown> = {};
    for (const name of Object.keys(spec.params)) {
      paramsObj[name] = spec.params[name]!.get();
    }
    const params = paramsObj as P;
    const buckets = new Map<G, T[]>();
    for (const item of collection.values()) {
      if (spec.predicate && !spec.predicate(item, params)) {
        continue;
      }
      const gKey = keySelector(item, params);
      let list = buckets.get(gKey);
      if (list === undefined) {
        list = [];
        buckets.set(gKey, list);
      }
      list.push(item);
    }
    const next = new Map<G, V>();
    for (const [gKey, list] of buckets.entries()) {
      next.set(gKey, computeGroup(list, gKey));
    }
    snapshotMap = next;
    for (const listener of listeners) {
      listener(snapshotMap);
    }
  };

  rebuild();
  const unsubs: Unsubscribe[] = [collection.subscribe(() => rebuild())];
  for (const name of Object.keys(spec.params)) {
    unsubs.push(spec.params[name]!.subscribe(() => rebuild()));
  }

  const dispose = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;
    for (let i = 0; i < unsubs.length; i++) {
      unsubs[i]!();
    }
    unsubs.length = 0;
    listeners.clear();
  };

  return {
    snapshot: () => snapshotMap,
    subscribe(listener: (snap: ReadonlyMap<G, V>) => void): Unsubscribe {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose,
    [Symbol.dispose](): void {
      dispose();
    },
  };
}

class LiveQueryBuilderImpl<T, K, P extends ParamsRecord, R>
  implements LiveQueryBuilder<T, K, P, R>
{
  private readonly collection: LiveCollection<T, K>;
  private readonly spec: LiveQuerySpec<T, K, P, R>;

  constructor(collection: LiveCollection<T, K>, spec: LiveQuerySpec<T, K, P, R>) {
    this.collection = collection;
    this.spec = spec;
  }

  withParam<Name extends string, V>(
    name: Name,
    param: LiveParam<V>,
  ): LiveQueryBuilder<T, K, P & { readonly [Key in Name]: V }, R> {
    if (!param || typeof param.get !== 'function' || typeof param.subscribe !== 'function') {
      throw new TypeError(LIVE_MESSAGES.invalidParam);
    }
    const nextParams = { ...this.spec.params, [name]: param } as {
      readonly [N in keyof (P & { readonly [Key in Name]: V })]: LiveParam<(P & { readonly [Key in Name]: V })[N]>;
    };
    return new LiveQueryBuilderImpl(this.collection, {
      ...this.spec,
      params: nextParams,
    });
  }

  where(predicate: (item: T, params: P) => boolean): LiveQueryBuilder<T, K, P, R> {
    const prev = this.spec.predicate;
    const combined = prev
      ? (item: T, params: P): boolean => prev(item, params) && predicate(item, params)
      : predicate;
    return new LiveQueryBuilderImpl(this.collection, { ...this.spec, predicate: combined });
  }

  orderBy<S>(keySelector: (item: T, params: P) => S, comparer?: KeyComparator<S>): LiveQueryBuilder<T, K, P, R> {
    return new LiveQueryBuilderImpl(this.collection, {
      ...this.spec,
      sortKeyFn: keySelector as (item: T, params: P) => unknown,
      sortDirection: OrderDir.Asc,
      sortComparer: comparer as KeyComparator<unknown> | undefined,
    });
  }

  orderByDescending<S>(keySelector: (item: T, params: P) => S, comparer?: KeyComparator<S>): LiveQueryBuilder<T, K, P, R> {
    return new LiveQueryBuilderImpl(this.collection, {
      ...this.spec,
      sortKeyFn: keySelector as (item: T, params: P) => unknown,
      sortDirection: OrderDir.Desc,
      sortComparer: comparer as KeyComparator<unknown> | undefined,
    });
  }

  skip(count: number): LiveQueryBuilder<T, K, P, R> {
    if (!Number.isSafeInteger(count) || count < 0) {
      throw new RangeError(LIVE_MESSAGES.invalidSkipTake('skip'));
    }
    return new LiveQueryBuilderImpl(this.collection, { ...this.spec, offset: count });
  }

  take(count: number): LiveQueryBuilder<T, K, P, R> {
    if (!Number.isSafeInteger(count) || count < 0) {
      throw new RangeError(LIVE_MESSAGES.invalidSkipTake('take'));
    }
    return new LiveQueryBuilderImpl(this.collection, { ...this.spec, limit: count });
  }

  select<NextR>(selector: (item: T, params: P) => NextR): LiveQueryBuilder<T, K, P, NextR> {
    return new LiveQueryBuilderImpl<T, K, P, NextR>(this.collection, {
      ...this.spec,
      selector,
    });
  }

  build(): LiveView<R> {
    return createLiveViewEngine(
      this.spec,
      () => this.collection.values(),
      (k) => this.collection.get(k),
      (fn) => this.collection.subscribe(fn),
    );
  }

  countBy<G>(keySelector: (item: T, params: P) => G): LiveGroupedView<G, number> {
    return createGroupedLiveView(this.collection, this.spec, keySelector, (list) => list.length);
  }

  groupBy<G>(keySelector: (item: T, params: P) => G): LiveGroupedView<G, readonly T[]> {
    return createGroupedLiveView(this.collection, this.spec, keySelector, (list) => Object.freeze(list));
  }

  aggregateBy<G, A>(
    keySelector: (item: T, params: P) => G,
    seed: A | ((groupKey: G) => A),
    reducer: (acc: A, item: T) => A,
  ): LiveGroupedView<G, A> {
    const seedIsFn = typeof seed === 'function';
    return createGroupedLiveView(this.collection, this.spec, keySelector, (list, gKey) => {
      let acc = seedIsFn ? (seed as (k: G) => A)(gKey) : seed;
      for (let i = 0; i < list.length; i++) {
        acc = reducer(acc, list[i]!);
      }
      return acc;
    });
  }
}

/** Create a keyed reactive collection emitting coalesced deltas for live LINQ views. */
export function createLiveCollection<T, K>(getKey: (item: T) => K): LiveCollection<T, K> {
  return new LiveCollectionImpl<T, K>(getKey);
}

/** Create an explicit reactive parameter that can be bound into live views via .withParam(). */
export function createLiveParam<V>(initial: V): LiveParam<V> {
  return new LiveParamImpl<V>(initial);
}
