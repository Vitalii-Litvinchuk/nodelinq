/**
 * Autonomous prioritized unbounded channel backed by @nodelinq/core/collections/priority-queue.
 * Quarantined in ./channels/prioritized so standard ./channels never pulls PriorityQueue.
 */

import { createPriorityQueue } from '@nodelinq/core/collections/priority-queue';
import type { Channel, PrioritizedChannelOptions } from './contracts.ts';
import { createChannelCore } from './core-channel.ts';

/** Create an unbounded channel delivering higher-priority items first according to comparator (min-first). */
/* @__NO_SIDE_EFFECTS__ */
export function createUnboundedPrioritizedChannel<T>(
  options?: PrioritizedChannelOptions<T>,
): Channel<T> {
  return createChannelCore<T>({
    capacity: Number.POSITIVE_INFINITY,
    fullMode: 'wait',
    singleReader: options?.singleReader === true,
    singleWriter: options?.singleWriter === true,
    createBuffer: () => {
      const pq = createPriorityQueue<T, T>({
        comparator: options?.comparator,
      });
      return {
        get length(): number {
          return pq.count;
        },
        get isEmpty(): boolean {
          return pq.isEmpty;
        },
        pushBack(item: T): void {
          pq.enqueue(item, item);
        },
        shift(): T | undefined {
          return pq.isEmpty ? undefined : pq.dequeue();
        },
        pop(): T | undefined {
          return undefined;
        },
        peekFront(): T | undefined {
          return pq.isEmpty ? undefined : pq.peek();
        },
      };
    },
  });
}

export type {
  Channel,
  ChannelReader,
  ChannelWriter,
  PrioritizedChannelOptions,
  TryReadResult,
} from './contracts.ts';
export { ChannelClosedError } from './errors.ts';
