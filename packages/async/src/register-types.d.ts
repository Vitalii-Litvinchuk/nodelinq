import type { AsyncSeq } from './contracts.ts';

declare module '@nodelinq/core' {
  interface Seq<T, S> {
    /** Transition this lazy sync sequence into a batched AsyncSeq preserving shape S. */
    asAsync(batchSize?: number): AsyncSeq<T, S>;
  }
}

export {};
