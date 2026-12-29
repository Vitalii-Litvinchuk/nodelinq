/**
 * Tree-shakeable 4-ary min-heap PriorityQueue implementation (System.Collections.Generic.PriorityQueue parity).
 */

import type {
  PriorityPeekResult,
  PriorityQueue,
  PriorityQueueOptions,
  PriorityRemoveResult,
} from './contracts.ts';
import {
  compareDefault,
  ensureHeapCapacity,
  heapifyBottomUp,
  siftDown,
  siftUp,
  type HeapStorage,
} from './heap-ops.ts';

const DEFAULT_QUEUE_CAPACITY = 16;

function resolveInitialCapacity(value: number | undefined): number {
  if (value === undefined) {
    return DEFAULT_QUEUE_CAPACITY;
  }
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError('PriorityQueue initialCapacity must be a non-negative safe integer.');
  }
  return value === 0 ? DEFAULT_QUEUE_CAPACITY : value;
}

/** Construct a lazy, GC-safe 4-ary min-heap PriorityQueue. */
/* @__NO_SIDE_EFFECTS__ */
export function createPriorityQueue<T, P = number>(options?: PriorityQueueOptions<T, P>): PriorityQueue<T, P> {
  const initCap = resolveInitialCapacity(options?.initialCapacity);
  const comparator = options?.comparator;
  const isNumeric = options?.numericPriority === true && comparator === undefined;

  const storage: HeapStorage<T, P> = {
    elements: new Array<T | undefined>(initCap),
    priorities: isNumeric ? new Float64Array(initCap) : new Array<P>(initCap),
    count: 0,
    isNumeric,
    comparator,
  };

  const enqueueOne = (element: T, priority: P): void => {
    const idx = storage.count;
    ensureHeapCapacity(storage, idx + 1);
    storage.count = idx + 1;
    siftUp(storage, idx, element, priority);
  };

  const enqueueRange = (items: Iterable<readonly [T, P]>): void => {
    if (items === null || items === undefined) {
      throw new TypeError('PriorityQueue items cannot be null or undefined.');
    }
    if (storage.count === 0) {
      for (const pair of items) {
        const idx = storage.count;
        ensureHeapCapacity(storage, idx + 1);
        storage.elements[idx] = pair[0];
        storage.priorities[idx] = pair[1];
        storage.count = idx + 1;
      }
      heapifyBottomUp(storage);
      return;
    }

    const batch: Array<readonly [T, P]> = [];
    for (const pair of items) {
      batch.push(pair);
    }
    if (batch.length === 0) {
      return;
    }
    if (batch.length > storage.count) {
      ensureHeapCapacity(storage, storage.count + batch.length);
      for (let i = 0; i < batch.length; i++) {
        const pair = batch[i]!;
        const idx = storage.count;
        storage.elements[idx] = pair[0];
        storage.priorities[idx] = pair[1];
        storage.count = idx + 1;
      }
      heapifyBottomUp(storage);
      return;
    }
    for (let i = 0; i < batch.length; i++) {
      const pair = batch[i]!;
      enqueueOne(pair[0], pair[1]);
    }
  };

  if (options?.initialItems !== undefined) {
    enqueueRange(options.initialItems);
  }

  const removeLastSlot = (): void => {
    const lastIdx = storage.count;
    storage.elements[lastIdx] = undefined;
    if (!storage.isNumeric) {
      (storage.priorities as Array<P | undefined>)[lastIdx] = undefined;
    }
  };

  const compareTwo = (a: P, b: P): number =>
    storage.comparator !== undefined ? storage.comparator(a, b) : compareDefault(a, b);

  return {
    get count(): number {
      return storage.count;
    },
    get capacity(): number {
      return storage.elements.length;
    },
    get isEmpty(): boolean {
      return storage.count === 0;
    },
    enqueue: enqueueOne,
    enqueueRange,
    peek(): T {
      if (storage.count === 0) {
        throw new RangeError('PriorityQueue is empty.');
      }
      return storage.elements[0] as T;
    },
    tryPeek(): PriorityPeekResult<T, P> {
      if (storage.count === 0) {
        return { ok: false };
      }
      return {
        ok: true,
        element: storage.elements[0] as T,
        priority: storage.priorities[0] as P,
      };
    },
    dequeue(): T {
      if (storage.count === 0) {
        throw new RangeError('PriorityQueue is empty.');
      }
      const root = storage.elements[0] as T;
      storage.count--;
      if (storage.count > 0) {
        const tailEl = storage.elements[storage.count] as T;
        const tailPri = storage.priorities[storage.count] as P;
        removeLastSlot();
        siftDown(storage, 0, tailEl, tailPri);
      } else {
        removeLastSlot();
      }
      return root;
    },
    tryDequeue(): PriorityPeekResult<T, P> {
      if (storage.count === 0) {
        return { ok: false };
      }
      const element = storage.elements[0] as T;
      const priority = storage.priorities[0] as P;
      storage.count--;
      if (storage.count > 0) {
        const tailEl = storage.elements[storage.count] as T;
        const tailPri = storage.priorities[storage.count] as P;
        removeLastSlot();
        siftDown(storage, 0, tailEl, tailPri);
      } else {
        removeLastSlot();
      }
      return { ok: true, element, priority };
    },
    enqueueDequeue(element: T, priority: P): T {
      if (storage.count === 0) {
        return element;
      }
      const rootPri = storage.priorities[0] as P;
      if (compareTwo(priority, rootPri) <= 0) {
        return element;
      }
      const root = storage.elements[0] as T;
      siftDown(storage, 0, element, priority);
      return root;
    },
    dequeueEnqueue(element: T, priority: P): T {
      if (storage.count === 0) {
        throw new RangeError('PriorityQueue is empty.');
      }
      const root = storage.elements[0] as T;
      siftDown(storage, 0, element, priority);
      return root;
    },
    remove(element: T, equality?: (a: T, b: T) => boolean): PriorityRemoveResult<T, P> {
      const n = storage.count;
      const eq = equality ?? Object.is;
      let matchIdx = -1;
      for (let i = 0; i < n; i++) {
        if (eq(storage.elements[i] as T, element)) {
          matchIdx = i;
          break;
        }
      }
      if (matchIdx === -1) {
        return { removed: false };
      }
      const removedElement = storage.elements[matchIdx] as T;
      const removedPriority = storage.priorities[matchIdx] as P;
      storage.count--;
      const lastEl = storage.elements[storage.count] as T;
      const lastPri = storage.priorities[storage.count] as P;
      removeLastSlot();

      if (matchIdx < storage.count) {
        if (matchIdx > 0 && compareTwo(lastPri, storage.priorities[(matchIdx - 1) >>> 2] as P) < 0) {
          siftUp(storage, matchIdx, lastEl, lastPri);
        } else {
          siftDown(storage, matchIdx, lastEl, lastPri);
        }
      }
      return { removed: true, element: removedElement, priority: removedPriority };
    },
    clear(): void {
      const n = storage.count;
      for (let i = 0; i < n; i++) {
        storage.elements[i] = undefined;
        if (!storage.isNumeric) {
          (storage.priorities as Array<P | undefined>)[i] = undefined;
        }
      }
      storage.count = 0;
    },
    *[Symbol.iterator](): IterableIterator<readonly [T, P]> {
      const n = storage.count;
      for (let i = 0; i < n; i++) {
        yield [storage.elements[i] as T, storage.priorities[i] as P] as const;
      }
    },
  };
}
