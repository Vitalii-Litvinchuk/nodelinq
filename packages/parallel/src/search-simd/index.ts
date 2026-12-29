/**
 * Autonomous tree-shakeable entry point for @nodelinq/parallel/search-simd.
 */

export type {
  SearchValuesLike,
  SimdByteSearchValues,
  SimdSearchOptions,
} from './contracts.ts';
export { createSimdByteSearchValues } from './simd-module.ts';
