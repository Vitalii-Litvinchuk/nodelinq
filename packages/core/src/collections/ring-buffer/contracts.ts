/**
 * Fixed-stride power-of-two circular buffer with O(1) push/shift/pop and GC slot nulling.
 */

export interface RingBuffer<T> {
  readonly length: number;
  readonly capacity: number;
  readonly isEmpty: boolean;
  pushBack(item: T): void;
  pushFront(item: T): void;
  shift(): T | undefined;
  pop(): T | undefined;
  peekFront(): T | undefined;
  peekBack(): T | undefined;
  clear(): void;
}
