/**
 * TypeScript contracts for shape-preserving batched async LINQ pipelines.
 */

import type { Readable } from 'node:stream';
import type {
  IEqualityComparer,
  Lower,
  NumericPolicy as NumericPolicyObj,
  ShapeToken,
  ShapeOfToken,
} from '@nodelinq/core';

/** Union of explicit numeric conversion policies for integer shapes. */
export type NumericPolicyValue = (typeof NumericPolicyObj)[keyof typeof NumericPolicyObj];

/** Type-level shape tag for lazy single-use AsyncIterator sequences. */
export interface AsyncIteratorShape {
  readonly kind: 'async-iterator';
}

/** Type-level shape tag for Node.js Readable streams. */
export interface ReadableShape {
  readonly kind: 'readable';
}

/** Concurrency, batching, ordering, and cancellation options for async operators. */
export interface AsyncOptions {
  readonly concurrency?: number;
  readonly batchSize?: number;
  readonly ordered?: 'ordered' | 'unordered';
  readonly signal?: AbortSignal;
}

/**
 * Resolves the return type of the closing `.$` getter on an AsyncSeq:
 * - AsyncIteratorShape -> lazy AsyncIterableIterator (no await needed)
 * - ReadableShape -> new Node.js Readable (preserves objectMode / highWaterMark)
 * - Any material collection shape S -> Promise<Lower<S, T>>
 */
export type AsyncLower<S, T> =
  S extends AsyncIteratorShape ? AsyncIterableIterator<T> :
  S extends ReadableShape ? Readable :
  Promise<Lower<S, T>>;

/** Shape-preserving batched async LINQ sequence supporting AsyncDisposable. */
export interface AsyncSeq<T, S = AsyncIteratorShape> extends AsyncIterable<T>, AsyncDisposable {
  /** Lower this lazy async pipeline back into its source shape S. */
  readonly $: AsyncLower<S, T>;
  /** Internal batched fast path yielding micro-batches instead of 1 Promise per item. */
  batches(batchSize?: number): AsyncIterable<readonly T[]>;
  where(
    predicate: (item: T, index: number, signal?: AbortSignal) => boolean | Promise<boolean>,
    options?: AsyncOptions,
  ): AsyncSeq<T, S>;
  select<R>(
    selector: (item: T, index: number, signal?: AbortSignal) => R | Promise<R>,
    options?: AsyncOptions,
  ): AsyncSeq<R, S>;
  selectMany<R>(
    selector: (item: T, index: number) => Iterable<R> | AsyncIterable<R> | Promise<Iterable<R> | AsyncIterable<R>>,
    options?: AsyncOptions,
  ): AsyncSeq<R, S>;
  skip(count: number): AsyncSeq<T, S>;
  take(count: number): AsyncSeq<T, S>;
  skipWhile(predicate: (item: T, index: number) => boolean | Promise<boolean>): AsyncSeq<T, S>;
  takeWhile(predicate: (item: T, index: number) => boolean | Promise<boolean>): AsyncSeq<T, S>;
  distinct(comparer?: IEqualityComparer<T>): AsyncSeq<T, S>;
  distinctBy<K>(keySelector: (item: T) => K | Promise<K>, comparer?: IEqualityComparer<K>): AsyncSeq<T, S>;
  buffer(size: number): AsyncSeq<T[], AsyncIteratorShape>;
  concat(other: Iterable<T> | AsyncIterable<T>): AsyncSeq<T, S>;
  numeric(policy: NumericPolicyValue): AsyncSeq<T, S>;
  withSignal(signal: AbortSignal): AsyncSeq<T, S>;
  withConcurrency(concurrency: number): AsyncSeq<T, S>;
  as<Tok extends ShapeToken>(target: Tok): AsyncSeq<T, ShapeOfToken<Tok>>;
  to<Tok extends ShapeToken>(target: Tok, signal?: AbortSignal): Promise<Lower<ShapeOfToken<Tok>, T>>;
  toNodeReadable(options?: { readonly highWaterMark?: number; readonly objectMode?: boolean; readonly signal?: AbortSignal }): Readable;
  toArray(signal?: AbortSignal): Promise<T[]>;
  toSet(signal?: AbortSignal): Promise<Set<T>>;
  toMap<K, V = T>(keySelector: (item: T) => K, valueSelector?: (item: T) => V): Promise<Map<K, V>>;
  first(predicate?: (item: T) => boolean | Promise<boolean>): Promise<T>;
  firstOrDefault(predicate?: (item: T) => boolean | Promise<boolean>): Promise<T | undefined>;
  last(predicate?: (item: T) => boolean | Promise<boolean>): Promise<T>;
  count(predicate?: (item: T) => boolean | Promise<boolean>): Promise<number>;
  countBy<K>(keySelector: (item: T) => K): Promise<Map<K, number>>;
  aggregateBy<K, TAcc>(
    keySelector: (item: T) => K,
    seed: TAcc | ((key: K) => TAcc),
    func: (acc: TAcc, item: T) => TAcc | Promise<TAcc>,
  ): Promise<Map<K, TAcc>>;
  any(predicate?: (item: T) => boolean | Promise<boolean>): Promise<boolean>;
  all(predicate: (item: T) => boolean | Promise<boolean>): Promise<boolean>;
  reduce<TAcc>(seed: TAcc, reducer: (acc: TAcc, item: T) => TAcc | Promise<TAcc>): Promise<TAcc>;
  forEach(action: (item: T, index: number) => void | Promise<void>): Promise<void>;
}

/** Report returned by installAsyncBridge(). */
export interface AsyncBridgeReport {
  readonly version: string;
  readonly operatorName: string;
  readonly installedOn: readonly string[];
  readonly conflicts: readonly string[];
  readonly alreadyInstalled: 'yes' | 'no';
}
