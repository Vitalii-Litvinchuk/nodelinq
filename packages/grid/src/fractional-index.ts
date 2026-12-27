/**
 * Base-62 lexicographic fractional indexing for O(1) row reordering in @nodelinq/live.
 * Keys never end in '0' (except implicit lower pad), guaranteeing an infinite open interval (a, b).
 */

import { BASE62_DIGITS, GRID_DEFAULTS, GRID_MESSAGES } from './config.ts';

const DIGIT_INDEX = new Map<string, number>();
for (let i = 0; i < BASE62_DIGITS.length; i++) {
  DIGIT_INDEX.set(BASE62_DIGITS[i]!, i);
}

const BASE = BASE62_DIGITS.length; // 62

function indexOfDigit(ch: string): number {
  const idx = DIGIT_INDEX.get(ch);
  if (idx === undefined) {
    throw new RangeError(`Invalid base-62 character "${ch}" in fractional key.`);
  }
  return idx;
}

function midpoint(a: string, b: string): string {
  let i = 0;
  const maxLen = Math.max(a.length, b.length);
  let prefix = '';

  while (i <= maxLen) {
    const da = i < a.length ? indexOfDigit(a[i]!) : 0;
    const db = i < b.length ? indexOfDigit(b[i]!) : BASE;

    if (da === db) {
      prefix += BASE62_DIGITS[da]!;
      i++;
      continue;
    }

    if (db - da > 1) {
      const mid = Math.floor((da + db) / 2);
      // Since da >= 0 and db - da >= 2, mid >= 1 unless da === 0 && db === 2 -> mid === 1.
      // Never returns '0' at the tail!
      return `${prefix}${BASE62_DIGITS[mid]!}`;
    }

    // db - da === 1: step inside a[i]'s subtree
    const tailA = i + 1 < a.length ? a.slice(i + 1) : '';
    return `${prefix}${BASE62_DIGITS[da]!}${midpoint(tailA, '')}`;
  }

  return `${prefix}V`;
}

function appendRandomJitter(key: string): string {
  let suffix = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint32Array(1);
    crypto.getRandomValues(bytes);
    let n = bytes[0]!;
    for (let i = 0; i < 4; i++) {
      const d = 1 + (n % (BASE - 1));
      suffix += BASE62_DIGITS[d]!;
      n = Math.floor(n / (BASE - 1));
    }
    return `${key}${suffix}`;
  }
  const d = 1 + Math.floor(Math.random() * (BASE - 1));
  return `${key}${BASE62_DIGITS[d]!}`;
}

/** Generate a base-62 key strictly between `a` and `b` (`a < key < b`). */
export function generateKeyBetween(a: string | null, b: string | null, jitter: boolean = false): string {
  if (a !== null && b !== null && a >= b) {
    throw new RangeError(GRID_MESSAGES.invalidFractionalBounds(a, b));
  }
  const raw = midpoint(a ?? '', b ?? '');
  return jitter ? appendRandomJitter(raw) : raw;
}

/** Generate `count` strictly ascending base-62 keys inside `(a, b)`. */
export function generateNKeysBetween(a: string | null, b: string | null, count: number): string[] {
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new RangeError(GRID_MESSAGES.invalidBatchCount);
  }
  if (count === 0) {
    return [];
  }
  if (a !== null && b !== null && a >= b) {
    throw new RangeError(GRID_MESSAGES.invalidFractionalBounds(a, b));
  }
  if (count === 1) {
    return [generateKeyBetween(a, b)];
  }
  if (b === null) {
    const out: string[] = [];
    let prev = a;
    for (let i = 0; i < count; i++) {
      const next = generateKeyBetween(prev, null);
      out.push(next);
      prev = next;
    }
    return out;
  }
  if (a === null) {
    const out: string[] = new Array<string>(count);
    let hi = b;
    for (let i = count - 1; i >= 0; i--) {
      const lo = generateKeyBetween(null, hi);
      out[i] = lo;
      hi = lo;
    }
    return out;
  }
  const midIdx = Math.floor(count / 2);
  const pivot = generateKeyBetween(a, b);
  const left = generateNKeysBetween(a, pivot, midIdx);
  const right = generateNKeysBetween(pivot, b, count - midIdx - 1);
  return [...left, pivot, ...right];
}

/** Deterministic composite comparator `[rank, rowId]` for ordered live views. */
export function compareRankedRows(
  a: { readonly rank: string; readonly id: string | number },
  b: { readonly rank: string; readonly id: string | number },
): number {
  if (a.rank < b.rank) return -1;
  if (a.rank > b.rank) return 1;
  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  return 0;
}

/** Report whether a fractional key exceeded the configured length threshold for single-writer rebalancing. */
export function needsRebalance(
  key: string,
  maxLength: number = GRID_DEFAULTS.fractionalRebalanceThreshold,
): boolean {
  return key.length > maxLength;
}
