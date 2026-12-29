/**
 * Structural duck-typed contracts for @nodelinq/live/channels-bridge
 * (zero dependency on @nodelinq/async).
 */

/** Structural TryReadResult compatible with @nodelinq/async/channels without importing it. */
export type ChannelBridgeTryReadResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false };

/** Structural reader accepting any AsyncIterable<T> or ChannelReader-like source with optional tryRead(). */
export type ReadableChannelLike<T> =
  | (AsyncIterable<T> & { readonly tryRead?: () => ChannelBridgeTryReadResult<T> })
  | {
      readAllAsync(signal?: AbortSignal): AsyncIterable<T>;
      readonly tryRead?: () => ChannelBridgeTryReadResult<T>;
    };

/** Minimal LiveCollection target contract matching @nodelinq/live's LiveCollection. */
export interface ChannelBridgeTarget<T, K = unknown> {
  setMany(items: Iterable<T>): void;
  deleteMany?(keys: Iterable<K>): void;
  batch(fn: () => void): void;
}

/** Configuration options for fromChannelReader(). */
export interface ChannelBridgeOptions<T, K = unknown> {
  readonly signal?: AbortSignal;
  /** Coalesce incoming items with requestAnimationFrame (browser 60fps rendering). */
  readonly coalesceRaf?: boolean;
  /** Coalesce incoming items by delay window in ms (Node.js batching). */
  readonly coalesceMs?: number;
  /** Custom batch applier; defaults to target.batch(() => target.setMany(items)). */
  readonly applyBatch?: (items: readonly T[], target: ChannelBridgeTarget<T, K>) => void;
  readonly onError?: (error: unknown) => void;
}

/** Subscription handle returned by fromChannelReader(). */
export interface ChannelBridgeHandle {
  readonly done: Promise<void>;
  dispose(): void;
  [Symbol.dispose](): void;
}
