/**
 * Autonomous tree-shakeable entry point for @nodelinq/core/collections/frozen.
 */

export type {
  FrozenDictionary,
  FrozenLookupResult,
  FrozenSet,
  FrozenStrategyKind,
} from './contracts.ts';
export { createFrozenDictionary, createFrozenSet } from './strategies.ts';
