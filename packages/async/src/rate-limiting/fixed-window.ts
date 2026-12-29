/**
 * Fixed-window rate limiter backed by monotonic TimeProvider timestamps and RingBuffer wait queue.
 */

import { DISPOSE_SYMBOL, getSystemTimeProvider, type ITimer } from '@nodelinq/core/time';
import type {
  FixedWindowRateLimiterOptions,
  RateLimiterStatistics,
  RateLimitLease,
  ReplenishingRateLimiter,
} from './contracts.ts';
import {
  ACQUIRED_NOOP_LEASE,
  createRetryAfterLease,
  createWaitQueue,
  REJECTED_LEASE,
} from './lease.ts';

/** Create a fixed-window rate limiter with optional manual or automatic replenishment. */
/* @__NO_SIDE_EFFECTS__ */
export function createFixedWindowRateLimiter(options: FixedWindowRateLimiterOptions): ReplenishingRateLimiter {
  const permitLimit = options.permitLimit;
  const windowMs = options.windowMs;
  const queueLimit = options.queueLimit ?? 0;
  const autoReplenish = options.autoReplenishment !== false;
  const tp = options.timeProvider ?? getSystemTimeProvider();

  if (!Number.isSafeInteger(permitLimit) || permitLimit <= 0) {
    throw new RangeError('permitLimit must be a positive safe integer.');
  }
  if (!Number.isFinite(windowMs) || windowMs <= 0) {
    throw new RangeError('windowMs must be positive.');
  }
  if (!Number.isSafeInteger(queueLimit) || queueLimit < 0) {
    throw new RangeError('queueLimit must be a non-negative safe integer.');
  }

  let availablePermits = permitLimit;
  let windowStartTs = tp.getTimestamp();
  let totalSuccessfulLeases = 0;
  let totalFailedLeases = 0;
  let disposed = false;
  let activeTimer: ITimer | undefined;

  const waitQueue = createWaitQueue(options.queueProcessingOrder ?? 'oldestFirst');

  const drainWaiters = (): void => {
    while (availablePermits > 0) {
      const next = waitQueue.peekActive();
      if (next === undefined || next.permitCount > availablePermits) {
        break;
      }
      waitQueue.shiftActive();
      availablePermits -= next.permitCount;
      totalSuccessfulLeases++;
      next.resolve(ACQUIRED_NOOP_LEASE);
    }
  };

  const clearTimer = (): void => {
    if (activeTimer !== undefined) {
      activeTimer.dispose();
      activeTimer = undefined;
    }
  };

  const syncWindow = (): number => {
    if (!autoReplenish) {
      return Math.max(0, windowMs - tp.getElapsedTime(windowStartTs, tp.getTimestamp()));
    }
    const elapsed = tp.getElapsedTime(windowStartTs, tp.getTimestamp());
    if (elapsed >= windowMs) {
      availablePermits = permitLimit;
      windowStartTs = tp.getTimestamp();
      drainWaiters();
      return windowMs;
    }
    return Math.max(0, windowMs - elapsed);
  };

  const scheduleQueueWakeup = (): void => {
    if (!autoReplenish || disposed || waitQueue.activeCount === 0 || activeTimer !== undefined) {
      return;
    }
    const remaining = Math.max(1, Math.ceil(syncWindow()));
    activeTimer = tp.createTimer(
      () => {
        activeTimer = undefined;
        if (disposed) return;
        syncWindow();
        if (waitQueue.activeCount > 0) {
          scheduleQueueWakeup();
        }
      },
      null,
      remaining,
      0,
    );
  };

  const tryReplenish = (): boolean => {
    if (disposed) return false;
    availablePermits = permitLimit;
    windowStartTs = tp.getTimestamp();
    drainWaiters();
    return true;
  };

  const attemptAcquire = (permitCount?: number): RateLimitLease => {
    if (disposed) {
      totalFailedLeases++;
      return REJECTED_LEASE;
    }
    const n = permitCount ?? 1;
    if (!Number.isSafeInteger(n) || n < 0) {
      throw new RangeError('permitCount must be a non-negative safe integer.');
    }
    if (n > permitLimit) {
      throw new RangeError('Requested permitCount exceeds permitLimit.');
    }
    const remaining = syncWindow();
    if (waitQueue.activeCount === 0 && n <= availablePermits) {
      availablePermits -= n;
      totalSuccessfulLeases++;
      return ACQUIRED_NOOP_LEASE;
    }
    totalFailedLeases++;
    return autoReplenish ? createRetryAfterLease(Math.ceil(remaining)) : REJECTED_LEASE;
  };

  const acquireAsync = (permitCount?: number, signal?: AbortSignal): Promise<RateLimitLease> => {
    if (disposed) {
      totalFailedLeases++;
      return Promise.resolve(REJECTED_LEASE);
    }
    if (signal?.aborted) {
      return Promise.reject(signal.reason);
    }
    const n = permitCount ?? 1;
    if (!Number.isSafeInteger(n) || n < 0 || n > permitLimit) {
      return Promise.reject(new RangeError('permitCount must be between 0 and permitLimit.'));
    }
    const remaining = syncWindow();
    if (waitQueue.activeCount === 0 && n <= availablePermits) {
      availablePermits -= n;
      totalSuccessfulLeases++;
      return Promise.resolve(ACQUIRED_NOOP_LEASE);
    }
    const pending = waitQueue.enqueue(n, queueLimit, signal);
    if (pending === undefined) {
      totalFailedLeases++;
      return Promise.resolve(autoReplenish ? createRetryAfterLease(Math.ceil(remaining)) : REJECTED_LEASE);
    }
    scheduleQueueWakeup();
    return pending;
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    clearTimer();
    waitQueue.rejectAll(new Error('FixedWindowRateLimiter has been disposed.'));
  };

  return {
    attemptAcquire,
    acquireAsync,
    tryReplenish,
    getStatistics(): RateLimiterStatistics {
      syncWindow();
      return {
        currentAvailablePermits: availablePermits,
        currentQueuedCount: waitQueue.activeCount,
        totalSuccessfulLeases,
        totalFailedLeases,
      };
    },
    dispose,
    [DISPOSE_SYMBOL]: dispose,
  };
}
