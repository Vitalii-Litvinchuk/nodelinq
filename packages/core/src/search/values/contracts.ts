/**
 * Public contracts for @nodelinq/core/search/values (System.Buffers.SearchValues parity).
 */

/** Pre-indexed character, byte, or multi-substring search table. */
export interface SearchValues<TInput, TItem = TInput> {
  contains(value: TItem): boolean;
  indexOfAny(input: TInput, startIndex?: number): number;
  indexOfAnyExcept(input: TInput, startIndex?: number): number;
  lastIndexOfAny(input: TInput, startIndex?: number): number;
  lastIndexOfAnyExcept(input: TInput, startIndex?: number): number;
}

/** String comparison mode for multi-substring SearchValues. */
export type StringSearchComparison = 'ordinal' | 'ordinalIgnoreCase';

/** Options for createStringSearchValues(). */
export interface StringSearchOptions {
  readonly comparison?: StringSearchComparison;
}
