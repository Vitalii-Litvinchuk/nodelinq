/**
 * Public entry point for @nodelinq/core.
 * Leaves all global JavaScript prototypes untouched.
 * To enable opt-in .$ / asEnumerable() on built-in collections, import '@nodelinq/core/bridge'.
 */

import type {
  AsEnumerableOptions,
  ArrayShape,
  Seq,
  ShapeOfSource,
} from '../contracts/linq.types.ts';
import {
  createEmptySequence,
  createRangeSequence,
  createRepeatSequence,
  createSequence,
  defineSequenceMethod,
  deleteSequenceMethod,
} from './sequence.ts';

export { defineSequenceMethod, deleteSequenceMethod };
export { NumericPolicy, ShapeKind, TextUnit } from '../config/linq.config.ts';
export {
  BridgeConflictError,
  BridgeVersionError,
  NumericLossError,
  SequenceConsumedError,
  ShapeViolationError,
} from './errors.ts';
export type * from '../contracts/linq.types.ts';

type ElementOf<TSource> =
  TSource extends string ? string :
  TSource extends Buffer ? number :
  TSource extends BigInt64Array | BigUint64Array ? bigint :
  TSource extends ArrayLike<infer T> ? T :
  TSource extends Map<infer K, infer V> ? readonly [K, V] :
  TSource extends ReadonlyMap<infer K, infer V> ? readonly [K, V] :
  TSource extends Iterable<infer T> ? T :
  unknown;

/**
 * Lift any supported collection into a lazy, shape-preserving LINQ sequence
 * without modifying global prototypes.
 */
export function $<TSource>(
  source: TSource,
  options?: AsEnumerableOptions,
): Seq<ElementOf<TSource>, ShapeOfSource<TSource>> {
  return createSequence<ElementOf<TSource>, ShapeOfSource<TSource>>(source, options);
}

/**
 * Canonical C#-style alias for `$()` supporting optional lifting settings
 * such as `{ unit: 'grapheme' }` for strings.
 */
export function asEnumerable<TSource>(
  source: TSource,
  options?: AsEnumerableOptions,
): Seq<ElementOf<TSource>, ShapeOfSource<TSource>> {
  return createSequence<ElementOf<TSource>, ShapeOfSource<TSource>>(source, options);
}

/** Static factory facade mirroring System.Linq.Enumerable. */
export const Linq = Object.freeze({
  /** Lift a collection into a lazy, shape-preserving sequence. */
  from: asEnumerable,
  /** Generate a lazy sequence of count consecutive integers starting at start. */
  range: (start: number, count: number): Seq<number, ArrayShape> => createRangeSequence(start, count),
  /** Generate a lazy sequence repeating a value count times. */
  repeat: <T>(value: T, count: number): Seq<T, ArrayShape> => createRepeatSequence(value, count),
  /** Return an empty sequence with Array shape. */
  empty: <T>(): Seq<T, ArrayShape> => createEmptySequence<T>(),
});
