/**
 * Autonomous tree-shakeable entry point for @nodelinq/live/channels-bridge.
 */

export type {
  ChannelBridgeHandle,
  ChannelBridgeOptions,
  ChannelBridgeTarget,
  ChannelBridgeTryReadResult,
  ReadableChannelLike,
} from './contracts.ts';
export { fromChannelReader } from './from-channel-reader.ts';
