/**
 * Multi-tier perimeter protection exercising ALL 6 @nodelinq/async/rate-limiting limiters:
 * TokenBucket (global), Partitioned(SlidingWindow) (per-merchant), Concurrency (partner fan-out),
 * FixedWindow (bulk imports), composed via ChainedRateLimiter.
 */

import {
  createChainedRateLimiter,
  createConcurrencyLimiter,
  createFixedWindowRateLimiter,
  createPartitionedRateLimiter,
  createSlidingWindowRateLimiter,
  createTokenBucketRateLimiter,
  type RateLimiter,
  type RateLimitLease,
} from '@nodelinq/async/rate-limiting';
import type { TimeProviderLike } from '@nodelinq/core/time';
import { CLEARFLOW_DEFAULTS } from '../../shared/config.ts';

export type PerimeterAcquireResult =
  | {
      readonly kind: 'acquired';
      readonly retryAfterMs: 0;
      readonly lease: RateLimitLease;
    }
  | {
      readonly kind: 'rejected';
      readonly reason: 'rate-limited' | 'bulk-limited';
      readonly retryAfterMs: number;
    };

export interface PerimeterLimiter {
  readonly partnerConcurrency: RateLimiter;
  tryAcquireOrder(merchantId: string): PerimeterAcquireResult;
  tryAcquireBulkImport(): PerimeterAcquireResult;
  getMerchantStats(merchantId: string): {
    readonly globalAvailable: number;
    readonly partitionCount: number;
    readonly partnerAvailable: number;
    readonly bulkAvailable: number;
  };
  dispose(): void;
}

export interface PerimeterLimiterOptions {
  readonly timeProvider?: TimeProviderLike;
  readonly globalTokenLimit?: number;
  readonly globalTokensPerPeriod?: number;
  readonly merchantWindowLimit?: number;
  readonly merchantWindowMs?: number;
  readonly bulkWindowLimit?: number;
  readonly partnerConcurrencyLimit?: number;
}

/** Build the perimeter rate-limiting stack with injectable TimeProviderLike for deterministic tests. */
export function createPerimeterLimiter(options: PerimeterLimiterOptions = {}): PerimeterLimiter {
  const timeProvider = options.timeProvider;
  const globalBucket = createTokenBucketRateLimiter({
    tokenLimit: options.globalTokenLimit ?? CLEARFLOW_DEFAULTS.globalTokenLimit,
    tokensPerPeriod: options.globalTokensPerPeriod ?? CLEARFLOW_DEFAULTS.globalTokensPerPeriod,
    replenishmentPeriodMs: CLEARFLOW_DEFAULTS.globalReplenishMs,
    autoReplenishment: true,
    ...(timeProvider ? { timeProvider } : {}),
  });

  const merchantPartitioned = createPartitionedRateLimiter<string>({
    maxPartitions: 256,
    createLimiter: () =>
      createSlidingWindowRateLimiter({
        permitLimit: options.merchantWindowLimit ?? CLEARFLOW_DEFAULTS.merchantWindowLimit,
        windowMs: options.merchantWindowMs ?? CLEARFLOW_DEFAULTS.merchantWindowMs,
        segmentsPerWindow: CLEARFLOW_DEFAULTS.merchantWindowSegments,
        autoReplenishment: true,
        ...(timeProvider ? { timeProvider } : {}),
      }),
  });

  const bulkFixedWindow = createFixedWindowRateLimiter({
    permitLimit: options.bulkWindowLimit ?? CLEARFLOW_DEFAULTS.bulkImportWindowLimit,
    windowMs: CLEARFLOW_DEFAULTS.bulkImportWindowMs,
    autoReplenishment: true,
    ...(timeProvider ? { timeProvider } : {}),
  });

  const partnerConcurrency = createConcurrencyLimiter({
    permitLimit: options.partnerConcurrencyLimit ?? CLEARFLOW_DEFAULTS.partnerConcurrencyLimit,
    queueLimit: 64,
    queueProcessingOrder: 'oldestFirst',
  });

  const merchantChains = new Map<string, RateLimiter>();

  function getChain(merchantId: string): RateLimiter {
    let chain = merchantChains.get(merchantId);
    if (!chain) {
      const scopedMerchantLimiter: RateLimiter = {
        attemptAcquire: (permits?: number) => merchantPartitioned.attemptAcquire(merchantId, permits),
        acquireAsync: (permits?: number, signal?: AbortSignal) =>
          merchantPartitioned.acquireAsync(merchantId, permits, signal),
        getStatistics: () => ({
          currentAvailablePermits: 0,
          currentQueuedCount: 0,
          totalSuccessfulLeases: 0,
          totalFailedLeases: 0,
        }),
        dispose: () => undefined,
        [Symbol.dispose]: () => undefined,
      };
      chain = createChainedRateLimiter([globalBucket, scopedMerchantLimiter]);
      merchantChains.set(merchantId, chain);
    }
    return chain;
  }

  return {
    partnerConcurrency,
    tryAcquireOrder(merchantId: string): PerimeterAcquireResult {
      const lease = getChain(merchantId).attemptAcquire(1);
      if (!lease.isAcquired) {
        return {
          kind: 'rejected',
          reason: 'rate-limited',
          retryAfterMs: lease.retryAfterMs ?? 250,
        };
      }
      return { kind: 'acquired', retryAfterMs: 0, lease };
    },
    tryAcquireBulkImport(): PerimeterAcquireResult {
      const lease = bulkFixedWindow.attemptAcquire(1);
      if (!lease.isAcquired) {
        return {
          kind: 'rejected',
          reason: 'bulk-limited',
          retryAfterMs: lease.retryAfterMs ?? 1000,
        };
      }
      return { kind: 'acquired', retryAfterMs: 0, lease };
    },
    getMerchantStats(_merchantId: string) {
      return {
        globalAvailable: globalBucket.getStatistics().currentAvailablePermits,
        partitionCount: merchantPartitioned.partitionCount,
        partnerAvailable: partnerConcurrency.getStatistics().currentAvailablePermits,
        bulkAvailable: bulkFixedWindow.getStatistics().currentAvailablePermits,
      };
    },
    dispose(): void {
      merchantChains.clear();
      globalBucket.dispose();
      merchantPartitioned.dispose();
      bulkFixedWindow.dispose();
      partnerConcurrency.dispose();
    },
  };
}
