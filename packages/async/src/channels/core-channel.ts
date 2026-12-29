/**
 * Shared O(1) RingBuffer channel core with backpressure, singleReader/singleWriter fast paths,
 * AbortSignal multiplexing, and dotnet/runtime#123544 completion resolution on synchronous tryRead().
 */

import { createRingBuffer, type RingBuffer } from '@nodelinq/core/collections/ring-buffer';
import { subscribeAbort } from '../internal/abort-hub.ts';
import type { BoundedChannelFullMode, Channel, TryReadResult } from './contracts.ts';
import { CHANNEL_MESSAGES, ChannelClosedError } from './errors.ts';

interface ReadWaiter<T> {
  readonly kind: 'read' | 'wait';
  cancelled: boolean;
  readonly resolveRead?: (value: T) => void;
  readonly resolveWait?: (ready: boolean) => void;
  readonly reject: (reason?: unknown) => void;
  cleanupAbort?: () => void;
}

interface WriteWaiter<T> {
  readonly kind: 'write' | 'wait';
  readonly item?: T;
  cancelled: boolean;
  readonly resolveWrite?: () => void;
  readonly resolveWait?: (canWrite: boolean) => void;
  readonly reject: (reason?: unknown) => void;
  cleanupAbort?: () => void;
}

interface ChannelBuffer<T> {
  readonly length: number;
  readonly isEmpty: boolean;
  pushBack(item: T): void;
  shift(): T | undefined;
  pop(): T | undefined;
  peekFront(): T | undefined;
}

interface ChannelEngineConfig<T> {
  readonly capacity: number;
  readonly fullMode: BoundedChannelFullMode;
  readonly singleReader: boolean;
  readonly singleWriter: boolean;
  readonly onItemDropped?: (item: T) => void;
  readonly createBuffer?: () => ChannelBuffer<T>;
}

/** Internal factory backing bounded, unbounded, and prioritized channels. */
/* @__NO_SIDE_EFFECTS__ */
export function createChannelCore<T>(config: ChannelEngineConfig<T>): Channel<T> {
  const initialBufCap = Number.isFinite(config.capacity) ? Math.min(config.capacity, 64) : 16;
  const buffer: ChannelBuffer<T> = config.createBuffer !== undefined
    ? config.createBuffer()
    : createRingBuffer<T>(Math.max(2, initialBufCap));

  let closed = false;
  let hasCloseError = false;
  let closeError: unknown;
  let completionSettled = false;

  let singleReadWaiter: ReadWaiter<T> | undefined;
  let readWaiters: RingBuffer<ReadWaiter<T>> | undefined;

  let singleWriteWaiter: WriteWaiter<T> | undefined;
  let writeWaiters: RingBuffer<WriteWaiter<T>> | undefined;

  let resolveCompletion!: () => void;
  let rejectCompletion!: (reason?: unknown) => void;
  const completion = new Promise<void>((res, rej) => {
    resolveCompletion = res;
    rejectCompletion = rej;
  });

  const settleCompletionIfDone = (): void => {
    if (!closed || completionSettled || !buffer.isEmpty) {
      return;
    }
    completionSettled = true;
    if (hasCloseError) {
      rejectCompletion(closeError);
    } else {
      resolveCompletion();
    }
  };

  const enqueueReadWaiter = (w: ReadWaiter<T>): void => {
    if (config.singleReader && singleReadWaiter === undefined && (readWaiters === undefined || readWaiters.isEmpty)) {
      singleReadWaiter = w;
      return;
    }
    if (readWaiters === undefined) {
      readWaiters = createRingBuffer<ReadWaiter<T>>(8);
    }
    if (singleReadWaiter !== undefined) {
      readWaiters.pushBack(singleReadWaiter);
      singleReadWaiter = undefined;
    }
    readWaiters.pushBack(w);
  };

  const shiftActiveReadWaiter = (): ReadWaiter<T> | undefined => {
    if (singleReadWaiter !== undefined) {
      const w = singleReadWaiter;
      singleReadWaiter = undefined;
      if (!w.cancelled) {
        w.cleanupAbort?.();
        return w;
      }
    }
    if (readWaiters === undefined) {
      return undefined;
    }
    while (!readWaiters.isEmpty) {
      const w = readWaiters.shift()!;
      if (!w.cancelled) {
        w.cleanupAbort?.();
        return w;
      }
    }
    return undefined;
  };

  const enqueueWriteWaiter = (w: WriteWaiter<T>): void => {
    if (config.singleWriter && singleWriteWaiter === undefined && (writeWaiters === undefined || writeWaiters.isEmpty)) {
      singleWriteWaiter = w;
      return;
    }
    if (writeWaiters === undefined) {
      writeWaiters = createRingBuffer<WriteWaiter<T>>(8);
    }
    if (singleWriteWaiter !== undefined) {
      writeWaiters.pushBack(singleWriteWaiter);
      singleWriteWaiter = undefined;
    }
    writeWaiters.pushBack(w);
  };

  const shiftActiveWriteWaiter = (): WriteWaiter<T> | undefined => {
    if (singleWriteWaiter !== undefined) {
      const w = singleWriteWaiter;
      singleWriteWaiter = undefined;
      if (!w.cancelled) {
        w.cleanupAbort?.();
        return w;
      }
    }
    if (writeWaiters === undefined) {
      return undefined;
    }
    while (!writeWaiters.isEmpty) {
      const w = writeWaiters.shift()!;
      if (!w.cancelled) {
        w.cleanupAbort?.();
        return w;
      }
    }
    return undefined;
  };

  const wakeWaitToReadInspectors = (): void => {
    while (true) {
      const peekSingle = singleReadWaiter;
      if (peekSingle !== undefined && !peekSingle.cancelled && peekSingle.kind === 'wait') {
        singleReadWaiter = undefined;
        peekSingle.cleanupAbort?.();
        peekSingle.resolveWait?.(true);
        continue;
      }
      if (readWaiters !== undefined && !readWaiters.isEmpty) {
        const front = readWaiters.peekFront()!;
        if (front.cancelled) {
          readWaiters.shift();
          continue;
        }
        if (front.kind === 'wait') {
          readWaiters.shift()!;
          front.cleanupAbort?.();
          front.resolveWait?.(true);
          continue;
        }
      }
      break;
    }
  };

  const wakeOneWriteWaiter = (): void => {
    if (closed || buffer.length >= config.capacity) {
      return;
    }
    const w = shiftActiveWriteWaiter();
    if (w === undefined) {
      return;
    }
    if (w.kind === 'wait') {
      w.resolveWait?.(true);
      return;
    }
    buffer.pushBack(w.item as T);
    w.resolveWrite?.();
    wakeWaitToReadInspectors();
  };

  const tryWriteInternal = (item: T): boolean => {
    if (closed) {
      return false;
    }

    // Fast path: deliver directly to a waiting readAsync consumer without touching buffer.
    if (buffer.isEmpty) {
      while (true) {
        const rw = shiftActiveReadWaiter();
        if (rw === undefined) break;
        if (rw.kind === 'read') {
          rw.resolveRead?.(item);
          return true;
        }
        // Buffer first if waiter is waitToReadAsync so subsequent tryRead() sees the item.
        buffer.pushBack(item);
        rw.resolveWait?.(true);
        wakeWaitToReadInspectors();
        return true;
      }
    }

    if (buffer.length < config.capacity) {
      buffer.pushBack(item);
      wakeWaitToReadInspectors();
      return true;
    }

    switch (config.fullMode) {
      case 'wait':
        return false;
      case 'dropOldest': {
        const dropped = buffer.shift();
        if (dropped !== undefined) config.onItemDropped?.(dropped);
        buffer.pushBack(item);
        wakeWaitToReadInspectors();
        return true;
      }
      case 'dropNewest': {
        const dropped = buffer.pop();
        if (dropped !== undefined) config.onItemDropped?.(dropped);
        buffer.pushBack(item);
        wakeWaitToReadInspectors();
        return true;
      }
      case 'dropWrite': {
        config.onItemDropped?.(item);
        return true;
      }
    }
  };

  const tryReadInternal = (): TryReadResult<T> => {
    if (!buffer.isEmpty) {
      const value = buffer.shift() as T;
      wakeOneWriteWaiter();
      settleCompletionIfDone();
      return { ok: true, value };
    }
    // Check pending direct write waiters when capacity > 0 shouldn't happen unless buffer empty.
    settleCompletionIfDone();
    return { ok: false };
  };

  const tryCompleteInternal = (error?: unknown): boolean => {
    if (closed) {
      return false;
    }
    closed = true;
    if (error !== undefined) {
      hasCloseError = true;
      closeError = error;
    }

    // Fail any writers waiting for buffer capacity.
    while (true) {
      const ww = shiftActiveWriteWaiter();
      if (ww === undefined) break;
      if (ww.kind === 'wait') {
        ww.resolveWait?.(false);
      } else {
        ww.reject(new ChannelClosedError(CHANNEL_MESSAGES.closed, hasCloseError ? closeError : undefined));
      }
    }

    // Wake any readers if buffer is empty (buffered items stay readable!).
    if (buffer.isEmpty) {
      while (true) {
        const rw = shiftActiveReadWaiter();
        if (rw === undefined) break;
        if (rw.kind === 'wait') {
          if (hasCloseError) {
            rw.reject(closeError);
          } else {
            rw.resolveWait?.(false);
          }
        } else {
          rw.reject(
            hasCloseError
              ? closeError
              : new ChannelClosedError(CHANNEL_MESSAGES.closed),
          );
        }
      }
    }

    settleCompletionIfDone();
    return true;
  };

  const reader = {
    completion,
    get count(): number {
      return buffer.length;
    },
    tryRead: tryReadInternal,
    tryPeek(): TryReadResult<T> {
      if (buffer.isEmpty) {
        return { ok: false };
      }
      return { ok: true, value: buffer.peekFront() as T };
    },
    waitToReadAsync(signal?: AbortSignal): Promise<boolean> {
      if (signal?.aborted) {
        return Promise.reject(signal.reason);
      }
      if (!buffer.isEmpty) {
        return Promise.resolve(true);
      }
      if (closed) {
        settleCompletionIfDone();
        return hasCloseError ? Promise.reject(closeError) : Promise.resolve(false);
      }
      return new Promise<boolean>((resolve, reject) => {
        const waiter: ReadWaiter<T> = {
          kind: 'wait',
          cancelled: false,
          resolveWait: resolve,
          reject,
        };
        if (signal !== undefined) {
          waiter.cleanupAbort = subscribeAbort(signal, () => {
            waiter.cancelled = true;
            reject(signal.reason);
          });
        }
        enqueueReadWaiter(waiter);
      });
    },
    readAsync(signal?: AbortSignal): Promise<T> {
      if (signal?.aborted) {
        return Promise.reject(signal.reason);
      }
      const fast = tryReadInternal();
      if (fast.ok) {
        return Promise.resolve(fast.value);
      }
      if (closed) {
        return Promise.reject(hasCloseError ? closeError : new ChannelClosedError(CHANNEL_MESSAGES.closed));
      }
      return new Promise<T>((resolve, reject) => {
        const waiter: ReadWaiter<T> = {
          kind: 'read',
          cancelled: false,
          resolveRead: resolve,
          reject,
        };
        if (signal !== undefined) {
          waiter.cleanupAbort = subscribeAbort(signal, () => {
            waiter.cancelled = true;
            reject(signal.reason);
          });
        }
        enqueueReadWaiter(waiter);
      });
    },
    async *readAllAsync(signal?: AbortSignal): AsyncIterableIterator<T> {
      while (await reader.waitToReadAsync(signal)) {
        while (true) {
          signal?.throwIfAborted();
          const res = tryReadInternal();
          if (!res.ok) break;
          yield res.value;
        }
      }
    },
  };

  const writer = {
    tryWrite: tryWriteInternal,
    waitToWriteAsync(signal?: AbortSignal): Promise<boolean> {
      if (signal?.aborted) {
        return Promise.reject(signal.reason);
      }
      if (closed) {
        return Promise.resolve(false);
      }
      if (buffer.length < config.capacity || config.fullMode !== 'wait') {
        return Promise.resolve(true);
      }
      return new Promise<boolean>((resolve, reject) => {
        const waiter: WriteWaiter<T> = {
          kind: 'wait',
          cancelled: false,
          resolveWait: resolve,
          reject,
        };
        if (signal !== undefined) {
          waiter.cleanupAbort = subscribeAbort(signal, () => {
            waiter.cancelled = true;
            reject(signal.reason);
          });
        }
        enqueueWriteWaiter(waiter);
      });
    },
    writeAsync(item: T, signal?: AbortSignal): Promise<void> {
      if (signal?.aborted) {
        return Promise.reject(signal.reason);
      }
      if (closed) {
        return Promise.reject(new ChannelClosedError(CHANNEL_MESSAGES.closed, hasCloseError ? closeError : undefined));
      }
      if (tryWriteInternal(item)) {
        return Promise.resolve();
      }
      return new Promise<void>((resolve, reject) => {
        const waiter: WriteWaiter<T> = {
          kind: 'write',
          item,
          cancelled: false,
          resolveWrite: resolve,
          reject,
        };
        if (signal !== undefined) {
          waiter.cleanupAbort = subscribeAbort(signal, () => {
            waiter.cancelled = true;
            reject(signal.reason);
          });
        }
        enqueueWriteWaiter(waiter);
      });
    },
    complete(error?: unknown): void {
      if (!tryCompleteInternal(error)) {
        throw new ChannelClosedError(CHANNEL_MESSAGES.invalidCompleteTwice);
      }
    },
    tryComplete: tryCompleteInternal,
  };

  return { reader, writer };
}
