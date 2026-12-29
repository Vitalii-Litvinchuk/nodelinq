/**
 * Unbounded channel factory (System.Threading.Channels.Channel.CreateUnbounded).
 */

import type { Channel, UnboundedChannelOptions } from './contracts.ts';
import { createChannelCore } from './core-channel.ts';

/** Create an unbounded FIFO channel backed by an O(1) RingBuffer. */
/* @__NO_SIDE_EFFECTS__ */
export function createUnboundedChannel<T>(options?: UnboundedChannelOptions): Channel<T> {
  return createChannelCore<T>({
    capacity: Infinity,
    fullMode: 'wait',
    singleReader: options?.singleReader === true,
    singleWriter: options?.singleWriter === true,
  });
}
