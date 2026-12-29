/**
 * Token-bucket rate limiter backed by monotonic TimeProvider refills and bounded wait queue.
 */

import { DISPOSE_SYMBOL, getSystemTimeProvider, type ITimer } from '@nodelinq/core/time';
import type {
  RateLimiterStatistics,
  RateLimitLease,
  ReplenishingRateLimiter,
  TokenBucketRateLimiterOptions,
} from './contracts.ts';
import {
  ACQUIRED_NOOP_LEASE,
  createRetryAfterLease,
  createWaitQueue,
  REJECTED_LEASE,
} from './lease.ts';

/** Create a token-bucket rate limiter with monotonic burst capacity and periodic token refills. */
/* @__NO_SIDE_EFFECTS__ */
export function createTokenBucketRateLimiter(options: TokenBucketRateLimiterOptions): ReplenishingRateLimiter {
  const tokenLimit = options.tokenLimit;
  const tokensPerPeriod = options.tokensPerPeriod;
  const periodMs = options.replenishmentPeriodMs;
  const queueLimit = options.queueLimit ?? 0;
  const autoReplenish = options.autoReplenishment !== false;
  const tp = options.timeProvider ?? getSystemTimeProvider();

  if (!Number.isSafeInteger(tokenLimit) || tokenLimit <= 0) {
    throw new RangeError('tokenLimit must be a positive safe integer.');
  }
  if (!Number.isSafeInteger(tokensPerPeriod) || tokensPerPeriod <= 0) {
    throw new RangeError('tokensPerPeriod must be a positive safe integer.');
  }
  if (!Number.isFinite(periodMs) || periodMs <= 0) {
    throw new RangeError('replenishmentPeriodMs must be positive.');
  }
  if (!Number.isSafeInteger(queueLimit) || queueLimit < 0) {
    throw new RangeError('queueLimit must be a non-negative safe integer.');
  }

  let availableTokens = tokenLimit;
  let lastRefillTs = tp.getTimestamp();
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

  const drainWaiters = (): void => {
    while (availableTokens > 0) {
      const next = waitQueue.peekActive();
      if (next === undefined || next.permitCount > availableTokens) {
        break;
      }
      waitQueue.shiftActive();
      availableTokens -= next.permitCount;
      totalSuccessfulLeases++;
      next.resolve(ACQUIRED_NOOP_LEASE);
    }
  };

  const syncTokens = (): number => {
    const nowTs = tp.getTimestamp();
    const elapsed = tp.getElapsedTime(lastRefillTs, nowTs);
    if (autoReplenish && elapsed >= periodMs) {
      const periods = Math.floor(elapsed / periodMs);
      availableTokens = Math.min(tokenLimit, availableTokens + periods * tokensPerPeriod);
      lastRefillTs = nowTs - ((elapsed % periodMs) * (tp.timestampFrequency / 1000));
      drainWaiters();
      return Math.max(0, periodMs - (elapsed % periodMs));
    }
    return Math.max(0, periodMs - elapsed);
  };

  const scheduleQueueWakeup = (): void => {
    if (!autoReplenish || disposed || waitQueue.activeCount === 0 || activeTimer !== undefined) {
      return;
    }
    const waitMs = Math.max(1, Math.ceil(syncTokens()));
    activeTimer = tp.createTimer(
      () => {
        activeTimer = undefined;
        if (disposed) return;
        syncTokens();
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
    const prev = availableTokens;
    availableTokens = Math.min(tokenLimit, availableTokens + tokensPerPeriod);
    lastRefillTs = tp.getTimestamp();
    drainWaiters();
    return availableTokens > prev || waitQueue.activeCount === 0;
  };

  const attemptAcquire = (permitCount?: number): RateLimitLease => {
    if (disposed) {
      totalFailedLeases++;
      return REJECTED_LEASE;
    }
    const n = permitCount ?? 1;
    if (!Number.isSafeInteger(n) || n < 0 || n > tokenLimit) {
      throw new RangeError('permitCount must be between 0 and tokenLimit.');
    }
    const remaining = syncTokens();
    if (waitQueue.activeCount === 0 && n <= availableTokens) {
      availableTokens -= n;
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
    if (!Number.isSafeInteger(n) || n < 0 || n > tokenLimit) {
      return Promise.reject(new RangeError('permitCount must be between 0 and tokenLimit.'));
    }
    const remaining = syncTokens();
    if (waitQueue.activeCount === 0 && n <= availableTokens) {
      availableTokens -= n;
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
    waitQueue.rejectAll(new Error('TokenBucketRateLimiter has been disposed.'));
  };

  return {
    attemptAcquire,
    acquireAsync,
    tryReplenish,
    getStatistics(): RateLimiterStatistics {
      syncTokens();
      return {
        currentAvailablePermits: availableTokens,
        currentQueuedCount: waitQueue.activeCount,
        totalSuccessfulLeases,
        totalFailedLeases,
      };
    },
    dispose,
    [DISPOSE_SYMBOL]: dispose,
  };
}
