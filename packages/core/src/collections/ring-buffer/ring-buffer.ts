/**
 * Power-of-two circular buffer avoiding O(N) Array.prototype.shift() copies.
 * Explicitly nulls popped/cleared slots so V8 GC never retains consumed values.
 */

import type { RingBuffer } from './contracts.ts';

const DEFAULT_RING_CAPACITY = 16;

function nextPowerOfTwo(n: number): number {
  const clamped = Math.max(2, Math.floor(n));
  return 1 << (32 - Math.clz32(clamped - 1));
}

class RingBufferImpl<T> implements RingBuffer<T> {
  private buffer: (T | undefined)[];
  private mask: number;
  private head = 0;
  private tail = 0;
  private count = 0;

  constructor(initialCapacity: number) {
    const cap = nextPowerOfTwo(initialCapacity);
    this.buffer = new Array<T | undefined>(cap);
    this.mask = cap - 1;
  }

  get length(): number {
    return this.count;
  }

  get capacity(): number {
    return this.buffer.length;
  }

  get isEmpty(): boolean {
    return this.count === 0;
  }

  pushBack(item: T): void {
    if (this.count === this.buffer.length) {
      this.grow();
    }
    this.buffer[this.tail] = item;
    this.tail = (this.tail + 1) & this.mask;
    this.count++;
  }

  pushFront(item: T): void {
    if (this.count === this.buffer.length) {
      this.grow();
    }
    this.head = (this.head - 1) & this.mask;
    this.buffer[this.head] = item;
    this.count++;
  }

  shift(): T | undefined {
    if (this.count === 0) {
      return undefined;
    }
    const item = this.buffer[this.head];
    this.buffer[this.head] = undefined;
    this.head = (this.head + 1) & this.mask;
    this.count--;
    return item;
  }

  pop(): T | undefined {
    if (this.count === 0) {
      return undefined;
    }
    this.tail = (this.tail - 1) & this.mask;
    const item = this.buffer[this.tail];
    this.buffer[this.tail] = undefined;
    this.count--;
    return item;
  }

  peekFront(): T | undefined {
    return this.count === 0 ? undefined : this.buffer[this.head];
  }

  peekBack(): T | undefined {
    if (this.count === 0) {
      return undefined;
    }
    return this.buffer[(this.tail - 1) & this.mask];
  }

  clear(): void {
    if (this.count === 0) {
      return;
    }
    const mask = this.mask;
    let idx = this.head;
    for (let i = 0; i < this.count; i++) {
      this.buffer[idx] = undefined;
      idx = (idx + 1) & mask;
    }
    this.head = 0;
    this.tail = 0;
    this.count = 0;
  }

  private grow(): void {
    const oldCap = this.buffer.length;
    const nextCap = oldCap * 2;
    const nextBuf = new Array<T | undefined>(nextCap);
    const mask = this.mask;
    let idx = this.head;
    for (let i = 0; i < this.count; i++) {
      nextBuf[i] = this.buffer[idx];
      idx = (idx + 1) & mask;
    }
    this.buffer = nextBuf;
    this.mask = nextCap - 1;
    this.head = 0;
    this.tail = this.count;
  }
}

/** Create a power-of-two O(1) ring buffer. */
/* @__NO_SIDE_EFFECTS__ */
export function createRingBuffer<T>(initialCapacity: number = DEFAULT_RING_CAPACITY): RingBuffer<T> {
  if (!Number.isFinite(initialCapacity) || initialCapacity < 1) {
    throw new RangeError('RingBuffer initialCapacity must be a positive finite number.');
  }
  return new RingBufferImpl<T>(initialCapacity);
}
