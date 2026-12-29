/**
 * Public contracts for @nodelinq/core/collections/priority-queue.
 */

/** Total ordering comparator returning negative when a < b, 0 when equal, positive when a > b. */
export type PriorityQueueComparator<P> = (a: P, b: P) => number;

/** Configuration options when constructing a 4-ary min PriorityQueue. */
export interface PriorityQueueOptions<T, P = number> {
  readonly initialCapacity?: number;
  readonly comparator?: PriorityQueueComparator<P>;
  /**
   * When true and comparator is omitted, priorities are stored in a contiguous Float64Array
   * (SoA layout) to avoid boxed number overhead on large heaps.
   */
  readonly numericPriority?: boolean;
  /** Optional initial entries heapified in O(n) bottom-up Floyd order. */
  readonly initialItems?: Iterable<readonly [T, P]>;
}

/** Discriminated peek/dequeue result matching TryReadResult conventions. */
export type PriorityPeekResult<T, P> =
  | { readonly ok: true; readonly element: T; readonly priority: P }
  | { readonly ok: false };

/** Result returned by O(n) PriorityQueue.remove(). */
export type PriorityRemoveResult<T, P> =
  | { readonly removed: true; readonly element: T; readonly priority: P }
  | { readonly removed: false };

/** 4-ary min-heap PriorityQueue with Floyd O(n) batch heapify and GC slot nulling. */
export interface PriorityQueue<T, P = number> {
  readonly count: number;
  readonly capacity: number;
  readonly isEmpty: boolean;
  enqueue(element: T, priority: P): void;
  enqueueRange(items: Iterable<readonly [T, P]>): void;
  peek(): T;
  tryPeek(): PriorityPeekResult<T, P>;
  dequeue(): T;
  tryDequeue(): PriorityPeekResult<T, P>;
  enqueueDequeue(element: T, priority: P): T;
  dequeueEnqueue(element: T, priority: P): T;
  /**
   * Removes the first matching element via O(n) linear scan and repairs heap order.
   * For high-frequency cancellations, prefer lazy invalidation (tombstone flag / stale-skip).
   */
  remove(element: T, equality?: (a: T, b: T) => boolean): PriorityRemoveResult<T, P>;
  clear(): void;
  [Symbol.iterator](): IterableIterator<readonly [T, P]>;
}
