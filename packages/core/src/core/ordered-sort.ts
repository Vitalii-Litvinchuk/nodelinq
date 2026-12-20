/**
 * Multi-key stable ordering and linear-time order statistics:
 * - full sort for materialization (orderBy / thenBy),
 * - O(n) scan for min/max element (first / last),
 * - QuickSelect average O(n) for elementAt(k).
 */

import type { SortKeySpec, SortRequest } from '../contracts/linq.types.ts';

/** Execute full sort or an order-statistic fast path for multi-key specs. */
export function sortValues<T>(request: SortRequest<T>): T[] | T | undefined {
  if (request.items.length === 0) {
    return request.mode === 'all' ? [] : undefined;
  }
  const indexed = precomputeKeys(request.items, request.keys);
  const cmp = buildComparator(request.keys);
  switch (request.mode) {
    case 'first':
      return selectExtremum(indexed, cmp, 'min');
    case 'last':
      return selectExtremum(indexed, cmp, 'max');
    case 'at':
      return selectAtIndex(indexed, cmp, request.index);
    default:
      indexed.sort(cmp);
      return extractValues(indexed);
  }
}

interface KeyedRow<T> {
  readonly value: T;
  readonly index: number;
  readonly keys: readonly unknown[];
}

function precomputeKeys<T>(items: readonly T[], specs: readonly SortKeySpec[]): KeyedRow<T>[] {
  const rows: KeyedRow<T>[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i] as T;
    const keys: unknown[] = [];
    for (let k = 0; k < specs.length; k++) {
      const spec = specs[k] as SortKeySpec;
      keys.push(spec.keyFn(item));
    }
    rows.push({ value: item, index: i, keys });
  }
  return rows;
}

function defaultCompare(a: unknown, b: unknown): number {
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
    return b === null ? 0 : -1;
  }
  if (b === null) {
    return 1;
  }
  if (a === undefined) {
    return b === undefined ? 0 : -1;
  }
  if (b === undefined) {
    return 1;
  }
  return (a as number) < (b as number) ? -1 : 1;
}

function buildComparator<T>(specs: readonly SortKeySpec[]): (a: KeyedRow<T>, b: KeyedRow<T>) => number {
  return (a: KeyedRow<T>, b: KeyedRow<T>): number => {
    for (let k = 0; k < specs.length; k++) {
      const spec = specs[k] as SortKeySpec;
      const raw = spec.comparer
        ? spec.comparer(a.keys[k], b.keys[k])
        : defaultCompare(a.keys[k], b.keys[k]);
      if (raw !== 0) {
        return spec.direction === 'desc' ? -raw : raw;
      }
    }
    return a.index - b.index;
  };
}

function selectExtremum<T>(
  rows: readonly KeyedRow<T>[],
  cmp: (a: KeyedRow<T>, b: KeyedRow<T>) => number,
  mode: 'min' | 'max',
): T {
  let best = rows[0] as KeyedRow<T>;
  for (let i = 1; i < rows.length; i++) {
    const current = rows[i] as KeyedRow<T>;
    const diff = cmp(current, best);
    if (mode === 'min' ? diff < 0 : diff > 0) {
      best = current;
    }
  }
  return best.value;
}

function selectAtIndex<T>(
  rows: KeyedRow<T>[],
  cmp: (a: KeyedRow<T>, b: KeyedRow<T>) => number,
  target: number,
): T | undefined {
  if (target < 0 || target >= rows.length) {
    return undefined;
  }
  let left = 0;
  let right = rows.length - 1;
  while (left < right) {
    const pivot = partition(rows, cmp, left, right);
    if (pivot === target) {
      return (rows[pivot] as KeyedRow<T>).value;
    }
    if (pivot < target) {
      left = pivot + 1;
    } else {
      right = pivot - 1;
    }
  }
  return (rows[left] as KeyedRow<T>).value;
}

function partition<T>(
  rows: KeyedRow<T>[],
  cmp: (a: KeyedRow<T>, b: KeyedRow<T>) => number,
  left: number,
  right: number,
): number {
  const mid = (left + right) >> 1;
  const pivotRow = rows[mid] as KeyedRow<T>;
  swap(rows, mid, right);
  let store = left;
  for (let i = left; i < right; i++) {
    if (cmp(rows[i] as KeyedRow<T>, pivotRow) < 0) {
      swap(rows, store, i);
      store++;
    }
  }
  swap(rows, store, right);
  return store;
}

function swap<T>(rows: KeyedRow<T>[], a: number, b: number): void {
  const tmp = rows[a] as KeyedRow<T>;
  rows[a] = rows[b] as KeyedRow<T>;
  rows[b] = tmp;
}

function extractValues<T>(rows: readonly KeyedRow<T>[]): T[] {
  const out: T[] = [];
  for (let i = 0; i < rows.length; i++) {
    out.push((rows[i] as KeyedRow<T>).value);
  }
  return out;
}
