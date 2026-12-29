/**
 * Four-strategy V8 lookup dispatch for FrozenDictionary and FrozenSet:
 * 1) Empty / Small (<= 8 entries, zero allocation)
 * 2) Int32Dense (contiguous typed index + Uint32Array presence bitmask)
 * 3) FastString (plain fast-properties object + Object.setPrototypeOf(t, null), ZERO Object.create(null) / Object.freeze)
 * 4) LengthMaskMap (native Map guarded by 32-bit string length bitmask)
 */

import type { FrozenDictionary, FrozenLookupResult, FrozenSet, FrozenStrategyKind } from './contracts.ts';

const SMALL_LINEAR_LIMIT = 8;
const FAST_STRING_LIMIT = 64;
const INT32_DENSE_MAX_SPAN = 65_536;
const ARRAY_INDEX_REGEX = /^(?:0|[1-9]\d*)$/;

const EMPTY_ITEMS: readonly never[] = Object.freeze([]);

function isAsciiNonArrayIndexFastKey(key: unknown): key is string {
  if (typeof key !== 'string' || key.length === 0 || key === '__proto__') {
    return false;
  }
  if (ARRAY_INDEX_REGEX.test(key)) {
    return false;
  }
  for (let i = 0; i < key.length; i++) {
    if (key.charCodeAt(i) > 0x7f) {
      return false;
    }
  }
  return true;
}

interface LookupStrategy<K> {
  readonly kind: FrozenStrategyKind;
  readonly lookupIndex: (key: K) => number;
}

function createEmptyStrategy<K>(): LookupStrategy<K> {
  return {
    kind: 'empty',
    lookupIndex: () => -1,
  };
}

function createSmallStrategy<K>(keys: readonly K[]): LookupStrategy<K> {
  const n = keys.length;
  return {
    kind: 'small',
    lookupIndex(key: K): number {
      for (let i = 0; i < n; i++) {
        if (Object.is(keys[i], key)) {
          return i;
        }
      }
      return -1;
    },
  };
}

function tryCreateInt32DenseStrategy<K>(keys: readonly K[]): LookupStrategy<K> | undefined {
  let min = 2147483647;
  let max = -2147483648;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (typeof k !== 'number' || !Number.isInteger(k) || k < -2147483648 || k > 2147483647 || Object.is(k, -0)) {
      return undefined;
    }
    if (k < min) min = k;
    if (k > max) max = k;
  }
  const span = max - min + 1;
  if (span <= 0 || span > INT32_DENSE_MAX_SPAN || span > Math.max(keys.length * 2, 64)) {
    return undefined;
  }

  const slotIndex = new Int32Array(span);
  const bitset = new Uint32Array((span + 31) >>> 5);
  for (let i = 0; i < keys.length; i++) {
    const offset = (keys[i] as number) - min;
    slotIndex[offset] = i;
    bitset[offset >>> 5]! |= 1 << (offset & 31);
  }

  return {
    kind: 'int32-dense',
    lookupIndex(key: K): number {
      if (typeof key !== 'number') {
        return -1;
      }
      const offset = key - min;
      if (offset < 0 || offset >= span || (offset | 0) !== offset) {
        return -1;
      }
      return (bitset[offset >>> 5]! & (1 << (offset & 31))) !== 0 ? (slotIndex[offset] as number) : -1;
    },
  };
}

function tryCreateFastStringStrategy<K>(keys: readonly K[]): LookupStrategy<K> | undefined {
  if (keys.length > FAST_STRING_LIMIT) {
    return undefined;
  }
  let minLen = 2147483647;
  let maxLen = 0;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (!isAsciiNonArrayIndexFastKey(k)) {
      return undefined;
    }
    if (k.length < minLen) minLen = k.length;
    if (k.length > maxLen) maxLen = k.length;
  }

  // Construct as a standard fast-mode object first, then detach Object.prototype once
  // so V8 preserves fast in-object/hidden-class properties (%HasFastProperties === true).
  const table: Record<string, number> = {};
  for (let i = 0; i < keys.length; i++) {
    table[keys[i] as string] = i;
  }
  Object.setPrototypeOf(table, null);

  return {
    kind: 'fast-string',
    lookupIndex(key: K): number {
      if (typeof key !== 'string') {
        return -1;
      }
      const len = key.length;
      if (len < minLen || len > maxLen) {
        return -1;
      }
      const idx = table[key];
      return idx !== undefined ? idx : -1;
    },
  };
}

function createLengthMaskMapStrategy<K>(keys: readonly K[]): LookupStrategy<K> {
  const indexMap = new Map<K, number>();
  let allStrings = true;
  let minLen = 2147483647;
  let maxLen = 0;
  let lenMask = 0;

  for (let i = 0; i < keys.length; i++) {
    const k = keys[i]!;
    indexMap.set(k, i);
    if (typeof k === 'string') {
      const len = k.length;
      if (len < minLen) minLen = len;
      if (len > maxLen) maxLen = len;
      lenMask |= 1 << (len & 31);
    } else {
      allStrings = false;
    }
  }

  return {
    kind: 'length-mask-map',
    lookupIndex(key: K): number {
      if (allStrings) {
        if (typeof key !== 'string') {
          return -1;
        }
        const len = key.length;
        if (len < minLen || len > maxLen || (lenMask & (1 << (len & 31))) === 0) {
          return -1;
        }
      }
      const idx = indexMap.get(key);
      return idx !== undefined ? idx : -1;
    },
  };
}

function buildLookupStrategy<K>(keys: readonly K[]): LookupStrategy<K> {
  if (keys.length === 0) {
    return createEmptyStrategy<K>();
  }
  if (keys.length <= SMALL_LINEAR_LIMIT) {
    return createSmallStrategy(keys);
  }
  return (
    tryCreateInt32DenseStrategy(keys)
    ?? tryCreateFastStringStrategy(keys)
    ?? createLengthMaskMapStrategy(keys)
  );
}

/** Build an immutable, read-optimized FrozenDictionary from key-value pairs (last write wins for duplicate keys). */
/* @__NO_SIDE_EFFECTS__ */
export function createFrozenDictionary<K, V>(entries: Iterable<readonly [K, V]>): FrozenDictionary<K, V> {
  if (entries === null || entries === undefined) {
    throw new TypeError('FrozenDictionary entries cannot be null or undefined.');
  }

  const dedup = new Map<K, V>();
  for (const pair of entries) {
    dedup.set(pair[0], pair[1]);
  }

  if (dedup.size === 0) {
    const emptyStrategy = createEmptyStrategy<K>();
    return {
      size: 0,
      strategy: emptyStrategy.kind,
      keys: EMPTY_ITEMS as readonly K[],
      values: EMPTY_ITEMS as readonly V[],
      has: () => false,
      get: () => undefined,
      tryGetValue: (): FrozenLookupResult<V> => ({ ok: false }),
      getOrDefault: (_k: K, fallback: V) => fallback,
      *entries(): IterableIterator<readonly [K, V]> {},
      *[Symbol.iterator](): IterableIterator<readonly [K, V]> {},
    };
  }

  const keysArr = new Array<K>(dedup.size);
  const valuesArr = new Array<V>(dedup.size);
  let cursor = 0;
  for (const [k, v] of dedup) {
    keysArr[cursor] = k;
    valuesArr[cursor] = v;
    cursor++;
  }
  const frozenKeys = Object.freeze(keysArr);
  const frozenValues = Object.freeze(valuesArr);
  const strategy = buildLookupStrategy(frozenKeys);

  function* iterateEntries(): IterableIterator<readonly [K, V]> {
    for (let i = 0; i < frozenKeys.length; i++) {
      yield [frozenKeys[i] as K, frozenValues[i] as V] as const;
    }
  }

  return {
    size: frozenKeys.length,
    strategy: strategy.kind,
    keys: frozenKeys,
    values: frozenValues,
    has(key: K): boolean {
      return strategy.lookupIndex(key) !== -1;
    },
    get(key: K): V | undefined {
      const idx = strategy.lookupIndex(key);
      return idx !== -1 ? frozenValues[idx] : undefined;
    },
    tryGetValue(key: K): FrozenLookupResult<V> {
      const idx = strategy.lookupIndex(key);
      if (idx === -1) {
        return { ok: false };
      }
      return { ok: true, value: frozenValues[idx] as V };
    },
    getOrDefault(key: K, fallback: V): V {
      const idx = strategy.lookupIndex(key);
      return idx !== -1 ? (frozenValues[idx] as V) : fallback;
    },
    entries: iterateEntries,
    [Symbol.iterator]: iterateEntries,
  };
}

/** Build an immutable, read-optimized FrozenSet from unique values. */
/* @__NO_SIDE_EFFECTS__ */
export function createFrozenSet<T>(values: Iterable<T>): FrozenSet<T> {
  if (values === null || values === undefined) {
    throw new TypeError('FrozenSet values cannot be null or undefined.');
  }

  const dedup = new Set<T>();
  for (const item of values) {
    dedup.add(item);
  }

  if (dedup.size === 0) {
    return {
      size: 0,
      strategy: 'empty',
      items: EMPTY_ITEMS as readonly T[],
      has: () => false,
      *values(): IterableIterator<T> {},
      *[Symbol.iterator](): IterableIterator<T> {},
    };
  }

  const frozenItems = Object.freeze(Array.from(dedup));
  const strategy = buildLookupStrategy(frozenItems);

  function* iterateValues(): IterableIterator<T> {
    for (let i = 0; i < frozenItems.length; i++) {
      yield frozenItems[i] as T;
    }
  }

  return {
    size: frozenItems.length,
    strategy: strategy.kind,
    items: frozenItems,
    has(item: T): boolean {
      return strategy.lookupIndex(item) !== -1;
    },
    values: iterateValues,
    [Symbol.iterator]: iterateValues,
  };
}
