/**
 * Public contracts for @nodelinq/async/channels (System.Threading.Channels semantics).
 */

export type BoundedChannelFullMode = 'wait' | 'dropOldest' | 'dropNewest' | 'dropWrite';

export type TryReadResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false };

export interface UnboundedChannelOptions {
  readonly singleReader?: boolean;
  readonly singleWriter?: boolean;
  readonly allowSynchronousContinuations?: boolean;
}

export interface PrioritizedChannelOptions<T> extends UnboundedChannelOptions {
  readonly comparator?: (a: T, b: T) => number;
}

export interface BoundedChannelOptions<T = unknown> {
  readonly capacity: number;
  readonly fullMode?: BoundedChannelFullMode;
  readonly onItemDropped?: (item: T) => void;
  readonly singleReader?: boolean;
  readonly singleWriter?: boolean;
}

export interface ChannelReader<T> {
  readonly completion: Promise<void>;
  readonly count: number;
  tryRead(): TryReadResult<T>;
  tryPeek(): TryReadResult<T>;
  waitToReadAsync(signal?: AbortSignal): Promise<boolean>;
  readAsync(signal?: AbortSignal): Promise<T>;
  readAllAsync(signal?: AbortSignal): AsyncIterableIterator<T>;
}

export interface ChannelWriter<T> {
  tryWrite(item: T): boolean;
  waitToWriteAsync(signal?: AbortSignal): Promise<boolean>;
  writeAsync(item: T, signal?: AbortSignal): Promise<void>;
  complete(error?: unknown): void;
  tryComplete(error?: unknown): boolean;
}

export interface Channel<T> {
  readonly reader: ChannelReader<T>;
  readonly writer: ChannelWriter<T>;
}
