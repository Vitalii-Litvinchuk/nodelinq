/**
 * Public structural contracts for @nodelinq/parallel/search-simd.
 * Compatible with @nodelinq/core/search/values without coupling.
 */

/** Structural duck-type matching @nodelinq/core/search/values SearchValues. */
export interface SearchValuesLike<TInput, TItem = TInput> {
  contains(value: TItem): boolean;
  indexOfAny(input: TInput, startIndex?: number): number;
  indexOfAnyExcept(input: TInput, startIndex?: number): number;
  lastIndexOfAny(input: TInput, startIndex?: number): number;
  lastIndexOfAnyExcept(input: TInput, startIndex?: number): number;
}

/** Configuration options for createSimdByteSearchValues(). */
export interface SimdSearchOptions {
  /** Minimum Uint8Array length (bytes) before engaging Wasm SIMD v128 kernel (default: 4096). */
  readonly simdThresholdBytes?: number;
  /** Force pure-JS Uint32Array scalar fallback (default: false). */
  readonly disableWasm?: boolean;
}

/** Byte SearchValues implementation reporting whether Wasm SIMD v128 is active. */
export interface SimdByteSearchValues extends SearchValuesLike<Uint8Array, number | Uint8Array> {
  readonly simdActive: boolean;
  readonly simdThresholdBytes: number;
}
