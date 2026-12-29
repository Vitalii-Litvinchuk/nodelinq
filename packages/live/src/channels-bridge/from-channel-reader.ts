/**
 * Connects any structural ReadableChannelLike<T> to a LiveCollection using synchronous tryRead()
 * burst draining and optional rAF / ms coalescing to avoid redundant UI re-renders.
 */

import { DISPOSE_SYMBOL } from '@nodelinq/core/time';
import type {
  ChannelBridgeHandle,
  ChannelBridgeOptions,
  ChannelBridgeTarget,
  ReadableChannelLike,
} from './contracts.ts';

interface RafHost {
  readonly requestAnimationFrame?: (cb: () => void) => number;
  readonly cancelAnimationFrame?: (id: number) => void;
}

function defaultApplyBatch<T, K>(items: readonly T[], target: ChannelBridgeTarget<T, K>): void {
  target.batch(() => {
    target.setMany(items);
  });
}

/** Stream messages from a ChannelReader or AsyncIterable into a LiveCollection in coalesced batches. */
/* @__NO_SIDE_EFFECTS__ */
export function fromChannelReader<T, K = unknown>(
  reader: ReadableChannelLike<T>,
  target: ChannelBridgeTarget<T, K>,
  options?: ChannelBridgeOptions<T, K>,
): ChannelBridgeHandle {
  const applyBatch = options?.applyBatch ?? defaultApplyBatch;
  const coalesceMs = options?.coalesceMs ?? 0;
  const rafHost = globalThis as unknown as RafHost;
  const coalesceRaf = options?.coalesceRaf === true && typeof rafHost.requestAnimationFrame === 'function';
  const signal = options?.signal;

  let disposed = false;
  let pendingItems: T[] = [];
  let scheduledTimer: ReturnType<typeof setTimeout> | undefined;
  let scheduledRaf: number | undefined;
  const iterable: AsyncIterable<T> =
    typeof (reader as { readAllAsync?: unknown }).readAllAsync === 'function'
      ? (reader as { readAllAsync(sig?: AbortSignal): AsyncIterable<T> }).readAllAsync(signal)
      : (reader as AsyncIterable<T>);
  const iterator = iterable[Symbol.asyncIterator]();

  const clearScheduled = (): void => {
    if (scheduledTimer !== undefined) {
      clearTimeout(scheduledTimer);
      scheduledTimer = undefined;
    }
    if (scheduledRaf !== undefined && typeof rafHost.cancelAnimationFrame === 'function') {
      rafHost.cancelAnimationFrame(scheduledRaf);
      scheduledRaf = undefined;
    }
  };

  const flush = (): void => {
    clearScheduled();
    if (pendingItems.length === 0) return;
    const batch = pendingItems;
    pendingItems = [];
    applyBatch(batch, target);
  };

  const drainSyncIntoPending = (): void => {
    if (typeof reader.tryRead !== 'function') return;
    while (!disposed) {
      const next = reader.tryRead();
      if (!next.ok) break;
      pendingItems.push(next.value);
    }
  };

  const scheduleFlush = (): void => {
    if (!coalesceRaf && coalesceMs <= 0) {
      flush();
      return;
    }
    if (coalesceRaf && typeof rafHost.requestAnimationFrame === 'function') {
      if (scheduledRaf === undefined) {
        scheduledRaf = rafHost.requestAnimationFrame(() => {
          scheduledRaf = undefined;
          flush();
        });
      }
      return;
    }
    if (scheduledTimer === undefined) {
      scheduledTimer = setTimeout(() => {
        scheduledTimer = undefined;
        flush();
      }, coalesceMs);
    }
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    clearScheduled();
    flush();
    if (typeof iterator.return === 'function') {
      Promise.resolve(iterator.return(undefined)).catch(() => {});
    }
  };

  const onAbort = (): void => {
    dispose();
  };
  if (signal !== undefined) {
    if (signal.aborted) {
      disposed = true;
    } else {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  }

  const done = (async (): Promise<void> => {
    if (disposed) return;
    try {
      while (!disposed) {
        const step = await iterator.next();
        if (disposed || step.done) break;
        pendingItems.push(step.value);
        // Drain any already-buffered synchronous messages immediately into the same LiveCollection batch
        drainSyncIntoPending();
        scheduleFlush();
      }
      flush();
    } catch (err) {
      if (!disposed) {
        options?.onError?.(err);
        throw err;
      }
    } finally {
      signal?.removeEventListener('abort', onAbort);
      clearScheduled();
    }
  })();

  return {
    done,
    dispose,
    [DISPOSE_SYMBOL]: dispose,
  };
}
