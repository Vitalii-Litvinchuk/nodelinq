/**
 * Sorted counted chunked B-Tree index (`fanout = 64`, split at `128`) built
 * on PACKED V8 arrays for fast O(log N) inserts, deletes, and Top-K slices.
 * Uses strict total ordering: `null < undefined < values < NaN` + primary key tie-breaker.
 */

import { LIVE_CONFIG } from './config.ts';
import type { KeyComparator, OrderDirection } from './contracts.ts';

/** Entry stored inside a sorted index chunk. */
export interface IndexedEntry<K> {
  readonly primaryKey: K;
  readonly sortKey: unknown;
}

/** Chunked sorted node tracking exact element count (`subtreeSize`). */
export interface BTreeNode<K> {
  keys: IndexedEntry<K>[];
  children: BTreeNode<K>[];
  subtreeSize: number;
  leaf: boolean;
}

function compareSortValues(a: unknown, b: unknown): number {
  if (a === b) {
    return 0;
  }
  const aIsNaN = typeof a === 'number' && Number.isNaN(a);
  const bIsNaN = typeof b === 'number' && Number.isNaN(b);
  if (aIsNaN && bIsNaN) {
    return 0;
  }
  if (aIsNaN) {
    return 1;
  }
  if (bIsNaN) {
    return -1;
  }
  if (a === null) {
    return -1;
  }
  if (b === null) {
    return 1;
  }
  if (a === undefined) {
    return -1;
  }
  if (b === undefined) {
    return 1;
  }
  return (a as number) < (b as number) ? -1 : 1;
}

function comparePrimaryKeys<K>(a: K, b: K): number {
  if (a === b) {
    return 0;
  }
  if (typeof a === 'number' && typeof b === 'number') {
    return compareSortValues(a, b);
  }
  const sa = String(a);
  const sb = String(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

function compareEntries<K>(
  a: IndexedEntry<K>,
  b: IndexedEntry<K>,
  direction: OrderDirection,
  comparer: KeyComparator<unknown> | undefined,
): number {
  const raw = comparer ? comparer(a.sortKey, b.sortKey) : compareSortValues(a.sortKey, b.sortKey);
  if (raw !== 0) {
    return direction === 'desc' ? -raw : raw;
  }
  return comparePrimaryKeys(a.primaryKey, b.primaryKey);
}

function createLeafNode<K>(): BTreeNode<K> {
  return { keys: [], children: [], subtreeSize: 0, leaf: true };
}

function lowerBound<K>(
  items: readonly IndexedEntry<K>[],
  target: IndexedEntry<K>,
  cmp: (a: IndexedEntry<K>, b: IndexedEntry<K>) => number,
): number {
  let lo = 0;
  let hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cmp(items[mid]!, target) < 0) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

function splitChild<K>(chunks: BTreeNode<K>[], index: number): void {
  const chunk = chunks[index]!;
  const mid = chunk.keys.length >> 1;
  const rightKeys = chunk.keys.splice(mid);
  const right: BTreeNode<K> = {
    keys: rightKeys,
    children: [],
    subtreeSize: rightKeys.length,
    leaf: true,
  };
  chunk.subtreeSize = chunk.keys.length;
  chunks.splice(index + 1, 0, right);
}

function insertNonFull<K>(
  chunks: BTreeNode<K>[],
  entry: IndexedEntry<K>,
  maxKeys: number,
  cmp: (a: IndexedEntry<K>, b: IndexedEntry<K>) => number,
): void {
  if (chunks.length === 0) {
    const first = createLeafNode<K>();
    first.keys.push(entry);
    first.subtreeSize = 1;
    chunks.push(first);
    return;
  }

  let lo = 0;
  let hi = chunks.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const last = chunks[mid]!.keys[chunks[mid]!.keys.length - 1]!;
    if (cmp(last, entry) < 0) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  const chunk = chunks[lo]!;
  const pos = lowerBound(chunk.keys, entry, cmp);
  chunk.keys.splice(pos, 0, entry);
  chunk.subtreeSize = chunk.keys.length;

  if (chunk.keys.length >= maxKeys * 2) {
    splitChild(chunks, lo);
  }
}

function deleteEntry<K>(
  chunks: BTreeNode<K>[],
  entry: IndexedEntry<K>,
  cmp: (a: IndexedEntry<K>, b: IndexedEntry<K>) => number,
): boolean {
  if (chunks.length === 0) {
    return false;
  }
  let lo = 0;
  let hi = chunks.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const last = chunks[mid]!.keys[chunks[mid]!.keys.length - 1]!;
    if (cmp(last, entry) < 0) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  const chunk = chunks[lo]!;
  const pos = lowerBound(chunk.keys, entry, cmp);
  if (pos < chunk.keys.length && chunk.keys[pos]!.primaryKey === entry.primaryKey) {
    chunk.keys.splice(pos, 1);
    chunk.subtreeSize = chunk.keys.length;
    if (chunk.keys.length === 0) {
      chunks.splice(lo, 1);
    }
    return true;
  }
  return false;
}

function collectSlice<K>(
  chunks: readonly BTreeNode<K>[],
  offset: number,
  limit: number | undefined,
): K[] {
  const out: K[] = [];
  let skipped = 0;
  const maxItems = limit === undefined ? Infinity : limit;
  if (maxItems <= 0) {
    return out;
  }
  for (let c = 0; c < chunks.length && out.length < maxItems; c++) {
    const chunk = chunks[c]!;
    if (skipped + chunk.subtreeSize <= offset) {
      skipped += chunk.subtreeSize;
      continue;
    }
    const startIdx = offset > skipped ? offset - skipped : 0;
    skipped += chunk.subtreeSize;
    for (let i = startIdx; i < chunk.keys.length && out.length < maxItems; i++) {
      out.push(chunk.keys[i]!.primaryKey);
    }
  }
  return out;
}

/** Sorted counted chunked B-Tree index providing fast O(log N) maintenance & Top-K slices. */
export class BTreeIndex<K> {
  private readonly chunks: BTreeNode<K>[] = [];
  private readonly cmp: (a: IndexedEntry<K>, b: IndexedEntry<K>) => number;
  private readonly maxKeys: number;
  private count = 0;

  constructor(
    direction: OrderDirection,
    comparer: KeyComparator<unknown> | undefined,
    maxKeys: number = LIVE_CONFIG.btreeMaxKeys,
  ) {
    this.maxKeys = maxKeys;
    this.cmp = (a, b) => compareEntries(a, b, direction, comparer);
  }

  get size(): number {
    return this.count;
  }

  clear(): void {
    this.chunks.length = 0;
    this.count = 0;
  }

  insert(primaryKey: K, sortKey: unknown): void {
    insertNonFull(this.chunks, { primaryKey, sortKey }, this.maxKeys, this.cmp);
    this.count++;
  }

  delete(primaryKey: K, sortKey: unknown): boolean {
    const removed = deleteEntry(this.chunks, { primaryKey, sortKey }, this.cmp);
    if (removed) {
      this.count--;
    }
    return removed;
  }

  slice(offset: number, limit: number | undefined): K[] {
    return collectSlice(this.chunks, offset, limit);
  }
}
