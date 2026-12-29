/**
 * Concurrency limiter restricting simultaneously active leases with bounded wait queue.
 */

import { DISPOSE_SYMBOL } from '@nodelinq/core/time';
import type {
  ConcurrencyLimiterOptions,
  RateLimiter,
  RateLimiterStatistics,
  RateLimitLease,
} from './contracts.ts';
import {
  createCallbackLease,
  createWaitQueue,
  REJECTED_LEASE,
} from './lease.ts';

function validatePermitCount(permitCount: number | undefined): number {
  const n = permitCount ?? 1;
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new RangeError('permitCount must be a non-negative safe integer.');
  }
  return n;
}

/** Create a concurrency rate limiter enforcing permitLimit active leases. */
/* @__NO_SIDE_EFFECTS__ */
export function createConcurrencyLimiter(options: ConcurrencyLimiterOptions): RateLimiter {
  const permitLimit = options.permitLimit;
  if (!Number.isSafeInteger(permitLimit) || permitLimit <= 0) {
    throw new RangeError('permitLimit must be a positive safe integer.');
  }
  const queueLimit = options.queueLimit ?? 0;
  if (!Number.isSafeInteger(queueLimit) || queueLimit < 0) {
    throw new RangeError('queueLimit must be a non-negative safe integer.');
  }

  let availablePermits = permitLimit;
  let totalSuccessfulLeases = 0;
  let totalFailedLeases = 0;
  let disposed = false;

  const waitQueue = createWaitQueue(options.queueProcessingOrder ?? 'oldestFirst');

  const releasePermits = (count: number): void => {
    if (disposed) return;
    availablePermits = Math.min(permitLimit, availablePermits + count);
    while (availablePermits > 0) {
      const next = waitQueue.peekActive();
      if (next === undefined || next.permitCount > availablePermits) {
        break;
      }
      waitQueue.shiftActive();
      availablePermits -= next.permitCount;
      totalSuccessfulLeases++;
      next.resolve(createCallbackLease(() => releasePermits(next.permitCount)));
    }
  };

  const attemptAcquire = (permitCount?: number): RateLimitLease => {
    if (disposed) {
      totalFailedLeases++;
      return REJECTED_LEASE;
    }
    const n = validatePermitCount(permitCount);
    if (n === 0) {
      totalSuccessfulLeases++;
      return createCallbackLease(() => {});
    }
    if (n > permitLimit) {
      throw new RangeError('Requested permitCount exceeds permitLimit.');
    }
    if (waitQueue.activeCount === 0 && n <= availablePermits) {
      availablePermits -= n;
      totalSuccessfulLeases++;
      return createCallbackLease(() => releasePermits(n));
    }
    totalFailedLeases++;
    return REJECTED_LEASE;
  };

  const acquireAsync = (permitCount?: number, signal?: AbortSignal): Promise<RateLimitLease> => {
    if (disposed) {
      totalFailedLeases++;
      return Promise.resolve(REJECTED_LEASE);
    }
    if (signal?.aborted) {
      return Promise.reject(signal.reason);
    }
    const n = validatePermitCount(permitCount);
    if (n > permitLimit) {
      return Promise.reject(new RangeError('Requested permitCount exceeds permitLimit.'));
    }
    if (n === 0 || (waitQueue.activeCount === 0 && n <= availablePermits)) {
      availablePermits -= n;
      totalSuccessfulLeases++;
      return Promise.resolve(createCallbackLease(() => releasePermits(n)));
    }
    const pending = waitQueue.enqueue(n, queueLimit, signal);
    if (pending === undefined) {
      totalFailedLeases++;
      return Promise.resolve(REJECTED_LEASE);
    }
    return pending;
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    waitQueue.rejectAll(new Error('ConcurrencyLimiter has been disposed.'));
  };

  return {
    attemptAcquire,
    acquireAsync,
    getStatistics(): RateLimiterStatistics {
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
