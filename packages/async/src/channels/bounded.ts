/**
 * Bounded channel factory (System.Threading.Channels.Channel.CreateBounded).
 */

import type { BoundedChannelOptions, Channel } from './contracts.ts';
import { createChannelCore } from './core-channel.ts';
import { CHANNEL_MESSAGES } from './errors.ts';

/** Create a bounded MPSC/MPMC channel with configurable overflow/backpressure policy. */
/* @__NO_SIDE_EFFECTS__ */
export function createBoundedChannel<T>(options: BoundedChannelOptions<T> | number): Channel<T> {
  const opts: BoundedChannelOptions<T> = typeof options === 'number' ? { capacity: options } : options;
  if (!Number.isInteger(opts.capacity) || opts.capacity < 1) {
    throw new RangeError(CHANNEL_MESSAGES.invalidCapacity);
  }
  return createChannelCore<T>({
    capacity: opts.capacity,
    fullMode: opts.fullMode ?? 'wait',
    singleReader: opts.singleReader === true,
    singleWriter: opts.singleWriter === true,
    onItemDropped: opts.onItemDropped,
  });
}
