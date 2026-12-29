/**
 * Autonomous tree-shakeable entry point for @nodelinq/async/channels (without PriorityQueue).
 */

export type {
  BoundedChannelFullMode,
  BoundedChannelOptions,
  Channel,
  ChannelReader,
  ChannelWriter,
  TryReadResult,
  UnboundedChannelOptions,
} from './contracts.ts';
export { ChannelClosedError } from './errors.ts';
export { createBoundedChannel } from './bounded.ts';
export { createUnboundedChannel } from './unbounded.ts';
