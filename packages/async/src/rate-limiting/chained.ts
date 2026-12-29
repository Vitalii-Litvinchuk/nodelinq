/**
 * Chained rate limiter composition with atomic rollback of earlier leases when any stage rejects.
 */

import { DISPOSE_SYMBOL } from '@nodelinq/core/time';
import type {
  RateLimiter,
  RateLimiterStatistics,
  RateLimitLease,
} from './contracts.ts';
import { createCallbackLease, REJECTED_LEASE } from './lease.ts';

function disposeAllReverse(leases: readonly RateLimitLease[]): void {
  for (let i = leases.length - 1; i >= 0; i--) {
    leases[i]!.dispose();
  }
}

/** Compose multiple RateLimiters sequentially with atomic rollback on partial failure. */
/* @__NO_SIDE_EFFECTS__ */
export function createChainedRateLimiter(limiters: readonly RateLimiter[]): RateLimiter {
  if (!Array.isArray(limiters) || limiters.length === 0) {
    throw new RangeError('createChainedRateLimiter requires at least one limiter.');
  }

  let totalSuccessfulLeases = 0;
  let totalFailedLeases = 0;
  let disposed = false;

  const attemptAcquire = (permitCount?: number): RateLimitLease => {
    if (disposed) {
      totalFailedLeases++;
      return REJECTED_LEASE;
    }
    const acquired: RateLimitLease[] = [];
    for (let i = 0; i < limiters.length; i++) {
      const lease = limiters[i]!.attemptAcquire(permitCount);
      if (!lease.isAcquired) {
        disposeAllReverse(acquired);
        lease.dispose();
        totalFailedLeases++;
        return lease;
      }
      acquired.push(lease);
    }
    totalSuccessfulLeases++;
    return createCallbackLease(() => disposeAllReverse(acquired));
  };

  const acquireAsync = async (permitCount?: number, signal?: AbortSignal): Promise<RateLimitLease> => {
    if (disposed) {
      totalFailedLeases++;
      return REJECTED_LEASE;
    }
    const acquired: RateLimitLease[] = [];
    try {
      for (let i = 0; i < limiters.length; i++) {
        const lease = await limiters[i]!.acquireAsync(permitCount, signal);
        if (!lease.isAcquired) {
          disposeAllReverse(acquired);
          lease.dispose();
          totalFailedLeases++;
          return lease;
        }
        acquired.push(lease);
      }
      totalSuccessfulLeases++;
      return createCallbackLease(() => disposeAllReverse(acquired));
    } catch (err) {
      disposeAllReverse(acquired);
      totalFailedLeases++;
      throw err;
    }
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    for (let i = 0; i < limiters.length; i++) {
      limiters[i]!.dispose();
    }
  };

  return {
    attemptAcquire,
    acquireAsync,
    getStatistics(): RateLimiterStatistics {
      let minPermits = Number.POSITIVE_INFINITY;
      let queued = 0;
      for (let i = 0; i < limiters.length; i++) {
        const st = limiters[i]!.getStatistics();
        if (st.currentAvailablePermits < minPermits) minPermits = st.currentAvailablePermits;
        queued += st.currentQueuedCount;
      }
      return {
        currentAvailablePermits: Number.isFinite(minPermits) ? minPermits : 0,
        currentQueuedCount: queued,
        totalSuccessfulLeases,
        totalFailedLeases,
      };
    },
    dispose,
    [DISPOSE_SYMBOL]: dispose,
  };
}
