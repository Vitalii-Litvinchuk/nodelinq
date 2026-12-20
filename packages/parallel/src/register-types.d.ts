import type { ParallelOptions, ParallelSeq } from './contracts.ts';

declare module '@nodelinq/core' {
  interface Seq<T, S> {
    /** Transition this lazy sync sequence into a multi-core ParallelSeq preserving shape S. */
    asParallel<TEnv extends Record<string, unknown> = Record<string, never>>(
      options?: ParallelOptions<TEnv>,
    ): ParallelSeq<T, S, TEnv>;
  }
}

export {};
