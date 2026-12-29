/**
 * O(1) Uint32Array(8) Latin1/ASCII bitset search with non-Latin1 Unicode Set fallback
 * for UTF-16 strings and raw Uint8Array buffers.
 */

import type { SearchValues } from './contracts.ts';

function validateStartIndex(startIndex: number | undefined, length: number, defaultValue: number): number {
  if (startIndex === undefined) {
    return defaultValue;
  }
  if (!Number.isSafeInteger(startIndex) || startIndex < 0 || startIndex >= length) {
    if (length === 0 && startIndex === 0) {
      return 0;
    }
    throw new RangeError('startIndex is out of range.');
  }
  return startIndex;
}

/** Build a bitset-accelerated character SearchValues<string>. */
export function createCharSearchValuesImpl(chars: string | Iterable<string>): SearchValues<string> {
  if (chars === null || chars === undefined) {
    throw new TypeError('SearchValues chars cannot be null or undefined.');
  }
  const bitset = new Uint32Array(8);
  let highChars: Set<number> | undefined;
  let hasAny = false;

  const addCode = (code: number): void => {
    hasAny = true;
    if (code <= 0xff) {
      bitset[code >>> 5]! |= 1 << (code & 31);
    } else {
      if (highChars === undefined) {
        highChars = new Set<number>();
      }
      highChars.add(code);
    }
  };

  if (typeof chars === 'string') {
    for (let i = 0; i < chars.length; i++) {
      addCode(chars.charCodeAt(i));
    }
  } else {
    for (const item of chars) {
      for (let i = 0; i < item.length; i++) {
        addCode(item.charCodeAt(i));
      }
    }
  }

  const containsCode = (code: number): boolean => {
    if (code <= 0xff) {
      return (bitset[code >>> 5]! & (1 << (code & 31))) !== 0;
    }
    return highChars !== undefined && highChars.has(code);
  };

  const indexOfAny = (input: string, startIndex?: number): number => {
    const n = input.length;
    if (n === 0) return -1;
    const start = validateStartIndex(startIndex, n, 0);
    if (!hasAny) return -1;
    for (let i = start; i < n; i++) {
      if (containsCode(input.charCodeAt(i))) {
        return i;
      }
    }
    return -1;
  };

  const indexOfAnyExcept = (input: string, startIndex?: number): number => {
    const n = input.length;
    if (n === 0) return -1;
    const start = validateStartIndex(startIndex, n, 0);
    if (!hasAny) return start;
    for (let i = start; i < n; i++) {
      if (!containsCode(input.charCodeAt(i))) {
        return i;
      }
    }
    return -1;
  };

  const lastIndexOfAny = (input: string, startIndex?: number): number => {
    const n = input.length;
    if (n === 0) return -1;
    const start = validateStartIndex(startIndex, n, n - 1);
    if (!hasAny) return -1;
    for (let i = start; i >= 0; i--) {
      if (containsCode(input.charCodeAt(i))) {
        return i;
      }
    }
    return -1;
  };

  const lastIndexOfAnyExcept = (input: string, startIndex?: number): number => {
    const n = input.length;
    if (n === 0) return -1;
    const start = validateStartIndex(startIndex, n, n - 1);
    if (!hasAny) return start;
    for (let i = start; i >= 0; i--) {
      if (!containsCode(input.charCodeAt(i))) {
        return i;
      }
    }
    return -1;
  };

  return {
    contains(value: string): boolean {
      if (!hasAny || value.length === 0) return false;
      if (value.length === 1) {
        return containsCode(value.charCodeAt(0));
      }
      return indexOfAny(value, 0) !== -1;
    },
    indexOfAny,
    indexOfAnyExcept,
    lastIndexOfAny,
    lastIndexOfAnyExcept,
  };
}

/** Build a 256-bit Uint32Array(8) byte SearchValues over Uint8Array. */
export function createByteSearchValuesImpl(bytes: Iterable<number>): SearchValues<Uint8Array, number | Uint8Array> {
  if (bytes === null || bytes === undefined) {
    throw new TypeError('SearchValues bytes cannot be null or undefined.');
  }
  const bitset = new Uint32Array(8);
  let hasAny = false;

  for (const b of bytes) {
    if (!Number.isInteger(b) || b < 0 || b > 255) {
      throw new RangeError(`SearchValues byte value must be in 0..255 (received ${String(b)}).`);
    }
    hasAny = true;
    bitset[b >>> 5]! |= 1 << (b & 31);
  }

  const hasByte = (b: number): boolean => (bitset[b >>> 5]! & (1 << (b & 31))) !== 0;

  const indexOfAny = (input: Uint8Array, startIndex?: number): number => {
    const n = input.length;
    if (n === 0) return -1;
    const start = validateStartIndex(startIndex, n, 0);
    if (!hasAny) return -1;
    for (let i = start; i < n; i++) {
      if (hasByte(input[i]!)) {
        return i;
      }
    }
    return -1;
  };

  const indexOfAnyExcept = (input: Uint8Array, startIndex?: number): number => {
    const n = input.length;
    if (n === 0) return -1;
    const start = validateStartIndex(startIndex, n, 0);
    if (!hasAny) return start;
    for (let i = start; i < n; i++) {
      if (!hasByte(input[i]!)) {
        return i;
      }
    }
    return -1;
  };

  const lastIndexOfAny = (input: Uint8Array, startIndex?: number): number => {
    const n = input.length;
    if (n === 0) return -1;
    const start = validateStartIndex(startIndex, n, n - 1);
    if (!hasAny) return -1;
    for (let i = start; i >= 0; i--) {
      if (hasByte(input[i]!)) {
        return i;
      }
    }
    return -1;
  };

  const lastIndexOfAnyExcept = (input: Uint8Array, startIndex?: number): number => {
    const n = input.length;
    if (n === 0) return -1;
    const start = validateStartIndex(startIndex, n, n - 1);
    if (!hasAny) return start;
    for (let i = start; i >= 0; i--) {
      if (!hasByte(input[i]!)) {
        return i;
      }
    }
    return -1;
  };

  return {
    contains(value: number | Uint8Array): boolean {
      if (!hasAny) return false;
      if (typeof value === 'number') {
        if (!Number.isInteger(value) || value < 0 || value > 255) return false;
        return hasByte(value);
      }
      return indexOfAny(value, 0) !== -1;
    },
    indexOfAny,
    indexOfAnyExcept,
    lastIndexOfAny,
    lastIndexOfAnyExcept,
  };
}
