/**
 * Public TypeScript contracts for multi-core PLINQ on Node.js worker_threads.
 */

import type { Lower, NumericPolicy as NumericPolicyObj } from '@nodelinq/core';

/** Union of explicit numeric conversion policies for integer shapes. */
export type NumericPolicyValue = (typeof NumericPolicyObj)[keyof typeof NumericPolicyObj];

/** Partitioning strategy across worker threads. */
export type ParallelPartitioning = 'range' | 'chunk';

/** Fallback policy when dynamic code generation is disallowed in V8. */
export type ParallelFallbackMode = 'sequential' | 'throw';

/** Options controlling @nodelinq/parallel execution. */
export interface ParallelOptions<TEnv extends Record<string, unknown> = Record<string, never>> {
  readonly degreeOfParallelism?: number;
  readonly partitioning?: ParallelPartitioning;
  readonly preserveOrder?: 'ordered' | 'unordered';
  readonly env?: TEnv;
  readonly minElementsThreshold?: number;
  readonly signal?: AbortSignal;
  readonly fallbackMode?: ParallelFallbackMode;
}

/** Serializable stage descriptor dispatched to worker threads. */
export type ParallelStage =
  | { readonly kind: 'where'; readonly fnSource: string }
  | { readonly kind: 'select'; readonly fnSource: string };

/** Shape-preserving parallel LINQ sequence with explicit `env` context. */
export interface ParallelSeq<
  T,
  S,
  TEnv extends Record<string, unknown> = Record<string, never>,
> {
  /** Lower back into Promise<Lower<S, T>> using worker_threads (or sequential fallback). */
  readonly $: Promise<Lower<S, T>>;
  withDegreeOfParallelism(threads: number): ParallelSeq<T, S, TEnv>;
  withEnv<TNext extends Record<string, unknown>>(env: TNext): ParallelSeq<T, S, TEnv & TNext>;
  asOrdered(): ParallelSeq<T, S, TEnv>;
  asUnordered(): ParallelSeq<T, S, TEnv>;
  numeric(policy: NumericPolicyValue): ParallelSeq<T, S, TEnv>;
  where(predicate: (item: T, env: Readonly<TEnv>) => boolean): ParallelSeq<T, S, TEnv>;
  select<R>(selector: (item: T, env: Readonly<TEnv>) => R): ParallelSeq<R, S, TEnv>;
  toArray(): Promise<T[]>;
  aggregate<TAcc>(
    seedFactory: () => TAcc,
    localUpdate: (acc: TAcc, item: T, env: Readonly<TEnv>) => TAcc,
    combine: (left: TAcc, right: TAcc) => TAcc,
  ): Promise<TAcc>;
}
