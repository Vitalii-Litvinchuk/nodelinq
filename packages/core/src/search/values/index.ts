/**
 * Autonomous tree-shakeable entry point for @nodelinq/core/search/values.
 */

export type { SearchValues, StringSearchComparison, StringSearchOptions } from './contracts.ts';
export {
  createByteSearchValues,
  createCharSearchValues,
  createStringSearchValues,
} from './search-values.ts';
