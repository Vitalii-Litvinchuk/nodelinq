/**
 * Public entry point for @nodelinq/parallel (PLINQ on Node.js worker_threads).
 */

import {
  defineSequenceMethod,
  deleteSequenceMethod,
  type ArrayShape,
  type ShapeOfSource,
} from '@nodelinq/core';
import type { ParallelOptions, ParallelSeq } from './contracts.ts';
import {
  createParallelSequence,
  ParallelSerializationError,
  ParallelUnavailableError,
} from './parallel-sequence.ts';
import { disposeWorkerPool } from './worker-pool.ts';

export type * from './contracts.ts';
export { PARALLEL_CONFIG } from './config.ts';
export {
  disposeWorkerPool,
  ParallelSerializationError,
  ParallelUnavailableError,
};

type ParallelElementOf<TSource> =
  TSource extends string ? string :
  TSource extends Buffer ? number :
  TSource extends BigInt64Array | BigUint64Array ? bigint :
  TSource extends ArrayLike<infer T> ? T :
  TSource extends Iterable<infer T> ? T :
  unknown;

/** Lift a collection into a multi-core ParallelSeq with explicit `env`. */
export function parallel$<
  TSource,
  TEnv extends Record<string, unknown> = Record<string, never>,
>(
  source: TSource,
  options?: ParallelOptions<TEnv>,
): ParallelSeq<ParallelElementOf<TSource>, ShapeOfSource<TSource> extends never ? ArrayShape : ShapeOfSource<TSource>, TEnv> {
  return createParallelSequence<
    ParallelElementOf<TSource>,
    ShapeOfSource<TSource> extends never ? ArrayShape : ShapeOfSource<TSource>,
    TEnv
  >(source, options);
}

/** Canonical alias for `parallel$()`. */
export const asParallel = parallel$;

/** Register `.asParallel(options?)` on @nodelinq/core sequences for direct chaining. */
export function registerParallelExtension(): void {
  defineSequenceMethod('asParallel', function <TEnv extends Record<string, unknown> = Record<string, never>>(
    this: unknown,
    options?: ParallelOptions<TEnv>,
  ) {
    return createParallelSequence(this, options);
  });
}

/** Remove `.asParallel()` from @nodelinq/core sequences (intended for isolated tests). */
export function unregisterParallelExtension(): void {
  deleteSequenceMethod('asParallel');
}
