/**
 * Sliding-window rate limiter using a fixed Uint32Array ring of segment counters
 * anchored to monotonic TimeProvider timestamps.
 */

import { DISPOSE_SYMBOL, getSystemTimeProvider, type ITimer } from '@nodelinq/core/time';
import type {
  RateLimiterStatistics,
  RateLimitLease,
  ReplenishingRateLimiter,
  SlidingWindowRateLimiterOptions,
} from './contracts.ts';
import {
  ACQUIRED_NOOP_LEASE,
  createRetryAfterLease,
  createWaitQueue,
  REJECTED_LEASE,
} from './lease.ts';

/** Create a sliding-window rate limiter splitting windowMs into fixed Uint32Array segments. */
/* @__NO_SIDE_EFFECTS__ */
export function createSlidingWindowRateLimiter(options: SlidingWindowRateLimiterOptions): ReplenishingRateLimiter {
  const permitLimit = options.permitLimit;
  const windowMs = options.windowMs;
  const segmentsPerWindow = options.segmentsPerWindow;
  const queueLimit = options.queueLimit ?? 0;
  const autoReplenish = options.autoReplenishment !== false;
  const tp = options.timeProvider ?? getSystemTimeProvider();

  if (!Number.isSafeInteger(permitLimit) || permitLimit <= 0) {
    throw new RangeError('permitLimit must be a positive safe integer.');
  }
  if (!Number.isFinite(windowMs) || windowMs <= 0) {
    throw new RangeError('windowMs must be positive.');
  }
  if (!Number.isSafeInteger(segmentsPerWindow) || segmentsPerWindow <= 0) {
    throw new RangeError('segmentsPerWindow must be a positive safe integer.');
  }
  if (!Number.isSafeInteger(queueLimit) || queueLimit < 0) {
    throw new RangeError('queueLimit must be a non-negative safe integer.');
  }

  const segmentMs = windowMs / segmentsPerWindow;
  const segmentCounts = new Uint32Array(segmentsPerWindow);
  let headIdx = 0;
  let totalUsed = 0;
  let lastSegmentTs = tp.getTimestamp();
  let totalSuccessfulLeases = 0;
  let totalFailedLeases = 0;
  let disposed = false;
  let activeTimer: ITimer | undefined;

  const waitQueue = createWaitQueue(options.queueProcessingOrder ?? 'oldestFirst');

  const clearTimer = (): void => {
    if (activeTimer !== undefined) {
      activeTimer.dispose();
      activeTimer = undefined;
    }
  };

  const advanceSegments = (steps: number): void => {
    if (steps <= 0) return;
    if (steps >= segmentsPerWindow) {
      segmentCounts.fill(0);
      totalUsed = 0;
      headIdx = 0;
      return;
    }
    for (let i = 0; i < steps; i++) {
      headIdx = (headIdx + 1) % segmentsPerWindow;
      const expired = segmentCounts[headIdx]!;
      totalUsed -= expired;
      segmentCounts[headIdx] = 0;
    }
  };

  const drainWaiters = (): void => {
    while (totalUsed < permitLimit) {
      const next = waitQueue.peekActive();
      if (next === undefined || totalUsed + next.permitCount > permitLimit) {
        break;
      }
      waitQueue.shiftActive();
      segmentCounts[headIdx]! += next.permitCount;
      totalUsed += next.permitCount;
      totalSuccessfulLeases++;
      next.resolve(ACQUIRED_NOOP_LEASE);
    }
  };

  const syncSegments = (): number => {
    const nowTs = tp.getTimestamp();
    const elapsed = tp.getElapsedTime(lastSegmentTs, nowTs);
    if (autoReplenish && elapsed >= segmentMs) {
      const steps = Math.floor(elapsed / segmentMs);
      advanceSegments(steps);
      lastSegmentTs = nowTs - ((elapsed % segmentMs) * (tp.timestampFrequency / 1000));
      drainWaiters();
      return Math.max(0, segmentMs - (elapsed % segmentMs));
    }
    return Math.max(0, segmentMs - elapsed);
  };

  const scheduleQueueWakeup = (): void => {
    if (!autoReplenish || disposed || waitQueue.activeCount === 0 || activeTimer !== undefined) {
      return;
    }
    const waitMs = Math.max(1, Math.ceil(syncSegments()));
    activeTimer = tp.createTimer(
      () => {
        activeTimer = undefined;
        if (disposed) return;
        syncSegments();
        if (waitQueue.activeCount > 0) {
          scheduleQueueWakeup();
        }
      },
      null,
      waitMs,
      0,
    );
  };

  const tryReplenish = (): boolean => {
    if (disposed) return false;
    advanceSegments(1);
    lastSegmentTs = tp.getTimestamp();
    drainWaiters();
    return true;
  };

  const attemptAcquire = (permitCount?: number): RateLimitLease => {
    if (disposed) {
      totalFailedLeases++;
      return REJECTED_LEASE;
    }
    const n = permitCount ?? 1;
    if (!Number.isSafeInteger(n) || n < 0 || n > permitLimit) {
      throw new RangeError('permitCount must be between 0 and permitLimit.');
    }
    const nextSegRemaining = syncSegments();
    if (waitQueue.activeCount === 0 && totalUsed + n <= permitLimit) {
      segmentCounts[headIdx]! += n;
      totalUsed += n;
      totalSuccessfulLeases++;
      return ACQUIRED_NOOP_LEASE;
    }
    totalFailedLeases++;
    return autoReplenish ? createRetryAfterLease(Math.ceil(nextSegRemaining)) : REJECTED_LEASE;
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
    const nextSegRemaining = syncSegments();
    if (waitQueue.activeCount === 0 && totalUsed + n <= permitLimit) {
      segmentCounts[headIdx]! += n;
      totalUsed += n;
      totalSuccessfulLeases++;
      return Promise.resolve(ACQUIRED_NOOP_LEASE);
    }
    const pending = waitQueue.enqueue(n, queueLimit, signal);
    if (pending === undefined) {
      totalFailedLeases++;
      return Promise.resolve(autoReplenish ? createRetryAfterLease(Math.ceil(nextSegRemaining)) : REJECTED_LEASE);
    }
    scheduleQueueWakeup();
    return pending;
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    clearTimer();
    waitQueue.rejectAll(new Error('SlidingWindowRateLimiter has been disposed.'));
  };

  return {
    attemptAcquire,
    acquireAsync,
    tryReplenish,
    getStatistics(): RateLimiterStatistics {
      syncSegments();
      return {
        currentAvailablePermits: Math.max(0, permitLimit - totalUsed),
        currentQueuedCount: waitQueue.activeCount,
        totalSuccessfulLeases,
        totalFailedLeases,
      };
    },
    dispose,
    [DISPOSE_SYMBOL]: dispose,
  };
}
