/**
 * Key-value lookup helper supporting both the native Map/Set fast path
 * and custom IEqualityComparer<K> bucketed hash tables.
 */

import type { IEqualityComparer, KeyLookup } from '../contracts/linq.types.ts';

/**
 * Create a native Map-backed lookup when no comparer is given, or a bucketed
 * table driven by comparer.hashCode() and comparer.equals() otherwise.
 */
export function createHashLookup<K, V>(comparer?: IEqualityComparer<K>): KeyLookup<K, V> {
  if (comparer === undefined) {
    const native = new Map<K, V>();
    return {
      has: (key: K) => native.has(key),
      get: (key: K) => native.get(key),
      set: (key: K, value: V) => {
        native.set(key, value);
      },
      entries: () => native.entries(),
    };
  }
  return createCustomLookup<K, V>(comparer);
}

interface BucketEntry<K, V> {
  readonly key: K;
  value: V;
}

function createCustomLookup<K, V>(comparer: IEqualityComparer<K>): KeyLookup<K, V> {
  const buckets = new Map<number, BucketEntry<K, V>[]>();
  const ordered: BucketEntry<K, V>[] = [];

  const findEntry = (key: K): BucketEntry<K, V> | undefined => {
    const hash = comparer.hashCode(key);
    const bucket = buckets.get(hash);
    if (bucket === undefined) {
      return undefined;
    }
    for (let i = 0; i < bucket.length; i++) {
      const entry = bucket[i] as BucketEntry<K, V>;
      if (comparer.equals(entry.key, key)) {
        return entry;
      }
    }
    return undefined;
  };

  return {
    has: (key: K) => findEntry(key) !== undefined,
    get: (key: K) => findEntry(key)?.value,
    set(key: K, value: V): void {
      const existing = findEntry(key);
      if (existing !== undefined) {
        existing.value = value;
        return;
      }
      const hash = comparer.hashCode(key);
      const entry: BucketEntry<K, V> = { key, value };
      ordered.push(entry);
      const bucket = buckets.get(hash);
      if (bucket === undefined) {
        buckets.set(hash, [entry]);
      } else {
        bucket.push(entry);
      }
    },
    *entries(): Iterable<readonly [K, V]> {
      for (let i = 0; i < ordered.length; i++) {
        const entry = ordered[i] as BucketEntry<K, V>;
        yield [entry.key, entry.value] as const;
      }
    },
  };
}
