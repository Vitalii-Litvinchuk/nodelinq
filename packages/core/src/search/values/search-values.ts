/**
 * Public factory adapters for @nodelinq/core/search/values.
 */

import { createStringSearchValuesImpl } from './aho-corasick.ts';
import { createByteSearchValuesImpl, createCharSearchValuesImpl } from './ascii-bitset.ts';
import type { SearchValues, StringSearchOptions } from './contracts.ts';

/** Create a bitset-backed SearchValues instance over UTF-16 characters. */
/* @__NO_SIDE_EFFECTS__ */
export function createCharSearchValues(chars: string | Iterable<string>): SearchValues<string> {
  return createCharSearchValuesImpl(chars);
}

/** Create a 256-bit Uint32Array(8) SearchValues instance over bytes (0..255). */
/* @__NO_SIDE_EFFECTS__ */
export function createByteSearchValues(bytes: Iterable<number>): SearchValues<Uint8Array, number | Uint8Array> {
  return createByteSearchValuesImpl(bytes);
}

/** Create a multi-substring SearchValues instance (RegExp <= 16 or flat Int32Array Aho-Corasick > 16). */
/* @__NO_SIDE_EFFECTS__ */
export function createStringSearchValues(
  needles: Iterable<string>,
  options?: StringSearchOptions,
): SearchValues<string> {
  return createStringSearchValuesImpl(needles, options);
}
