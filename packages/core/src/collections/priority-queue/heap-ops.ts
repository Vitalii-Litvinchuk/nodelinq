/**
 * 4-ary SoA min-heap operations (parent = (i - 1) >>> 2, firstChild = (i << 2) + 1)
 * with Floyd bottom-up O(n) heapify and GC slot clearing.
 */

import type { PriorityQueueComparator } from './contracts.ts';

/** Backing Structure-of-Arrays (SoA) storage shared between heap operations and facade. */
export interface HeapStorage<T, P> {
  elements: Array<T | undefined>;
  priorities: P[] | Float64Array;
  count: number;
  readonly isNumeric: boolean;
  readonly comparator: PriorityQueueComparator<P> | undefined;
}

/** Default 3-way comparison supporting numbers, strings, bigints, and Dates. */
export function compareDefault<P>(a: P, b: P): number {
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

function comparePriority<T, P>(storage: HeapStorage<T, P>, a: P, b: P): number {
  if (storage.comparator !== undefined) {
    return storage.comparator(a, b);
  }
  return compareDefault(a, b);
}

/** Grow both parallel element and priority buffers by 2x when full. */
export function ensureHeapCapacity<T, P>(storage: HeapStorage<T, P>, minCapacity: number): void {
  const current = storage.elements.length;
  if (minCapacity <= current) {
    return;
  }
  let nextCap = current > 0 ? current * 2 : 16;
  while (nextCap < minCapacity) {
    nextCap *= 2;
  }
  storage.elements.length = nextCap;
  if (storage.isNumeric) {
    const prev = storage.priorities as Float64Array;
    const grown = new Float64Array(nextCap);
    grown.set(prev.subarray(0, storage.count));
    storage.priorities = grown;
  } else {
    (storage.priorities as P[]).length = nextCap;
  }
}

/** Move entry at `index` upward until 4-ary min-heap invariant holds. */
export function siftUp<T, P>(storage: HeapStorage<T, P>, index: number, element: T, priority: P): void {
  const elements = storage.elements;
  const priorities = storage.priorities;
  let i = index;
  while (i > 0) {
    const parent = (i - 1) >>> 2;
    const parentPriority = priorities[parent] as P;
    if (comparePriority(storage, priority, parentPriority) >= 0) {
      break;
    }
    elements[i] = elements[parent];
    priorities[i] = parentPriority;
    i = parent;
  }
  elements[i] = element;
  priorities[i] = priority;
}

/** Move entry at `index` downward across up to 4 children until min-heap invariant holds. */
export function siftDown<T, P>(storage: HeapStorage<T, P>, index: number, element: T, priority: P): void {
  const elements = storage.elements;
  const priorities = storage.priorities;
  const count = storage.count;
  let i = index;

  while (true) {
    const firstChild = (i << 2) + 1;
    if (firstChild >= count) {
      break;
    }
    const end = firstChild + 4 < count ? firstChild + 4 : count;
    let minChild = firstChild;
    let minPriority = priorities[firstChild] as P;

    for (let c = firstChild + 1; c < end; c++) {
      const candidate = priorities[c] as P;
      if (comparePriority(storage, candidate, minPriority) < 0) {
        minPriority = candidate;
        minChild = c;
      }
    }

    if (comparePriority(storage, priority, minPriority) <= 0) {
      break;
    }

    elements[i] = elements[minChild];
    priorities[i] = minPriority;
    i = minChild;
  }

  elements[i] = element;
  priorities[i] = priority;
}

/** Establish 4-ary heap order in O(n) using bottom-up Floyd sifting. */
export function heapifyBottomUp<T, P>(storage: HeapStorage<T, P>): void {
  const count = storage.count;
  if (count <= 1) {
    return;
  }
  const lastParent = (count - 2) >>> 2;
  for (let i = lastParent; i >= 0; i--) {
    const el = storage.elements[i] as T;
    const pri = storage.priorities[i] as P;
    siftDown(storage, i, el, pri);
  }
}
