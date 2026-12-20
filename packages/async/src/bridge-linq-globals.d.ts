import type { AsyncIteratorShape, AsyncSeq, ReadableShape } from './contracts.ts';

declare global {
  interface AsyncIteratorObject<T, TReturn, TNext> {
    asEnumerable(batchSize?: number): AsyncSeq<T, AsyncIteratorShape>;
    readonly linq: AsyncSeq<T, AsyncIteratorShape>;
  }
}

declare module 'node:stream' {
  interface Readable {
    asEnumerable(batchSize?: number): AsyncSeq<unknown, ReadableShape>;
    readonly linq: AsyncSeq<unknown, ReadableShape>;
  }
}

export {};
