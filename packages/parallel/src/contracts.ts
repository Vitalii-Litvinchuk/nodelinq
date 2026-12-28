/**
 * Public TypeScript contracts for multi-core parallel collection execution on Node.js worker_threads.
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

/** Serializable stage descriptor dispatched to worker threads (inline source or CSP-safe ESM export). */
export type ParallelStage =
  | { readonly kind: 'where'; readonly fnSource: string }
  | { readonly kind: 'select'; readonly fnSource: string }
  | { readonly kind: 'where'; readonly moduleUrl: string; readonly exportName: string }
  | { readonly kind: 'select'; readonly moduleUrl: string; readonly exportName: string };

/** Shape-preserving parallel sequence with explicit `env` and static ESM worker module stages. */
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
  /** CSP-safe predicate imported inside workers without `new Function()`. */
  whereModule(moduleUrl: string | URL, exportName?: string): ParallelSeq<T, S, TEnv>;
  /** CSP-safe mapper imported inside workers without `new Function()`. */
  selectModule<R>(moduleUrl: string | URL, exportName?: string): ParallelSeq<R, S, TEnv>;
  toArray(): Promise<T[]>;
  aggregate<TAcc>(
    seedFactory: () => TAcc,
    localUpdate: (acc: TAcc, item: T, env: Readonly<TEnv>) => TAcc,
    combine: (left: TAcc, right: TAcc) => TAcc,
  ): Promise<TAcc>;
  /** CSP-safe associative aggregate backed by static ESM module exports inside workers. */
  aggregateModule<TAcc>(
    moduleUrl: string | URL,
    seedExport: string,
    updateExport: string,
    combine: (left: TAcc, right: TAcc) => TAcc,
  ): Promise<TAcc>;
}
