/**
 * Public contracts for @nodelinq/core/collections/frozen
 * (System.Collections.Frozen immutable lookup dictionaries and sets).
 */

/** Backing strategy chosen automatically at freeze time. */
export type FrozenStrategyKind = 'empty' | 'small' | 'int32-dense' | 'fast-string' | 'length-mask-map';

/** Try-pattern return type avoiding undefined vs missing-key ambiguity. */
export type FrozenLookupResult<V> =
  | { readonly ok: true; readonly value: V }
  | { readonly ok: false };

/** Read-optimized immutable key-value dictionary. */
export interface FrozenDictionary<K, V> {
  readonly size: number;
  readonly strategy: FrozenStrategyKind;
  readonly keys: readonly K[];
  readonly values: readonly V[];
  has(key: K): boolean;
  get(key: K): V | undefined;
  tryGetValue(key: K): FrozenLookupResult<V>;
  getOrDefault(key: K, fallback: V): V;
  entries(): IterableIterator<readonly [K, V]>;
  [Symbol.iterator](): IterableIterator<readonly [K, V]>;
}

/** Read-optimized immutable value set. */
export interface FrozenSet<T> {
  readonly size: number;
  readonly strategy: FrozenStrategyKind;
  readonly items: readonly T[];
  has(item: T): boolean;
  values(): IterableIterator<T>;
  [Symbol.iterator](): IterableIterator<T>;
}
