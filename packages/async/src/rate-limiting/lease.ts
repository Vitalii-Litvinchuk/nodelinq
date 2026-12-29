/**
 * Zero-allocation static lease singletons, idempotent callback leases,
 * and dual-order wait queue (RingBuffer oldestFirst / Array stack newestFirst) with AbortHub.
 */

import { createRingBuffer, type RingBuffer } from '@nodelinq/core/collections/ring-buffer';
import { DISPOSE_SYMBOL } from '@nodelinq/core/time';
import { subscribeAbort } from '../internal/abort-hub.ts';
import type { RateLimitLease, RateLimitQueueProcessingOrder } from './contracts.ts';

function noop(): void {}

/** Reusable acquired lease with zero release side effect (non-concurrency limiters). */
export const ACQUIRED_NOOP_LEASE: RateLimitLease = /* @__PURE__ */ Object.freeze({
  isAcquired: true,
  dispose: noop,
  [DISPOSE_SYMBOL]: noop,
});

/** Reusable rejected lease without retry-after hint. */
export const REJECTED_LEASE: RateLimitLease = /* @__PURE__ */ Object.freeze({
  isAcquired: false,
  dispose: noop,
  [DISPOSE_SYMBOL]: noop,
});

/** Construct a rejected lease carrying retryAfterMs hint. */
/* @__NO_SIDE_EFFECTS__ */
export function createRetryAfterLease(retryAfterMs: number): RateLimitLease {
  return {
    isAcquired: false,
    retryAfterMs,
    dispose: noop,
    [DISPOSE_SYMBOL]: noop,
  };
}

/** Construct an idempotent acquired lease executing onDispose at most once. */
/* @__NO_SIDE_EFFECTS__ */
export function createCallbackLease(onDispose: () => void): RateLimitLease {
  let disposed = false;
  const release = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;
    onDispose();
  };
  return {
    isAcquired: true,
    dispose: release,
    [DISPOSE_SYMBOL]: release,
  };
}

/** Queued acquireAsync waiter node. */
export interface QueuedAcquireRequest {
  readonly permitCount: number;
  cancelled: boolean;
  readonly resolve: (lease: RateLimitLease) => void;
  readonly reject: (reason?: unknown) => void;
  cleanupAbort?: () => void;
}

/** Wait queue supporting oldestFirst FIFO (RingBuffer) and newestFirst LIFO stack. */
export interface WaitQueue {
  readonly activeCount: number;
  enqueue(
    permitCount: number,
    queueLimit: number,
    signal?: AbortSignal,
  ): Promise<RateLimitLease> | undefined;
  shiftActive(): QueuedAcquireRequest | undefined;
  peekActive(): QueuedAcquireRequest | undefined;
  rejectAll(reason: unknown): void;
}

/** Build a WaitQueue bounded by queueLimit with automatic AbortHub cleanup. */
/* @__NO_SIDE_EFFECTS__ */
export function createWaitQueue(order: RateLimitQueueProcessingOrder): WaitQueue {
  let fifo: RingBuffer<QueuedAcquireRequest> | undefined;
  let lifo: QueuedAcquireRequest[] | undefined;
  let activeCount = 0;

  const pushNode = (node: QueuedAcquireRequest): void => {
    if (order === 'newestFirst') {
      if (lifo === undefined) lifo = [];
      lifo.push(node);
    } else {
      if (fifo === undefined) fifo = createRingBuffer<QueuedAcquireRequest>(8);
      fifo.pushBack(node);
    }
    activeCount++;
  };

  const popRaw = (): QueuedAcquireRequest | undefined => {
    if (order === 'newestFirst') {
      return lifo !== undefined && lifo.length > 0 ? lifo.pop() : undefined;
    }
    return fifo !== undefined && !fifo.isEmpty ? fifo.shift() : undefined;
  };

  const peekRaw = (): QueuedAcquireRequest | undefined => {
    if (order === 'newestFirst') {
      return lifo !== undefined && lifo.length > 0 ? lifo[lifo.length - 1] : undefined;
    }
    return fifo !== undefined && !fifo.isEmpty ? fifo.peekFront() : undefined;
  };

  return {
    get activeCount(): number {
      return activeCount;
    },
    enqueue(permitCount: number, queueLimit: number, signal?: AbortSignal): Promise<RateLimitLease> | undefined {
      if (signal?.aborted) {
        return Promise.reject(signal.reason);
      }
      if (activeCount >= queueLimit) {
        return undefined;
      }

      return new Promise<RateLimitLease>((resolve, reject) => {
        const node: QueuedAcquireRequest = {
          permitCount,
          cancelled: false,
          resolve,
          reject,
        };
        if (signal !== undefined) {
          node.cleanupAbort = subscribeAbort(signal, () => {
            if (!node.cancelled) {
              node.cancelled = true;
              if (activeCount > 0) activeCount--;
              reject(signal.reason);
            }
          });
        }
        pushNode(node);
      });
    },
    peekActive(): QueuedAcquireRequest | undefined {
      while (true) {
        const head = peekRaw();
        if (head === undefined) {
          return undefined;
        }
        if (head.cancelled) {
          popRaw();
          continue;
        }
        return head;
      }
    },
    shiftActive(): QueuedAcquireRequest | undefined {
      while (true) {
        const next = popRaw();
        if (next === undefined) {
          return undefined;
        }
        if (next.cancelled) {
          continue;
        }
        if (activeCount > 0) activeCount--;
        next.cleanupAbort?.();
        return next;
      }
    },
    rejectAll(reason: unknown): void {
      while (true) {
        const next = popRaw();
        if (next === undefined) {
          break;
        }
        if (!next.cancelled) {
          next.cancelled = true;
          next.cleanupAbort?.();
          next.reject(reason);
        }
      }
      activeCount = 0;
    },
  };
}
