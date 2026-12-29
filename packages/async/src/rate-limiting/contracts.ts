/**
 * Public contracts for @nodelinq/async/rate-limiting (System.Threading.RateLimiting parity).
 */

import type { TimeProviderLike } from '@nodelinq/core/time';

/** Queue draining order when permits become available. */
export type RateLimitQueueProcessingOrder = 'oldestFirst' | 'newestFirst';

/** Lease handle returned by attemptAcquire() and acquireAsync(). */
export interface RateLimitLease {
  readonly isAcquired: boolean;
  readonly retryAfterMs?: number;
  readonly metadata?: Readonly<Record<string, unknown>>;
  dispose(): void;
  [Symbol.dispose](): void;
}

/** Snapshot telemetry reported by getStatistics(). */
export interface RateLimiterStatistics {
  readonly currentAvailablePermits: number;
  readonly currentQueuedCount: number;
  readonly totalSuccessfulLeases: number;
  readonly totalFailedLeases: number;
}

/** Base rate limiter interface compatible with structural RateLimiterLike consumers. */
export interface RateLimiter {
  attemptAcquire(permitCount?: number): RateLimitLease;
  acquireAsync(permitCount?: number, signal?: AbortSignal): Promise<RateLimitLease>;
  getStatistics(): RateLimiterStatistics;
  dispose(): void;
  [Symbol.dispose](): void;
}

/** Limiter exposing explicit manual replenishment for deterministic tests/schedulers. */
export interface ReplenishingRateLimiter extends RateLimiter {
  tryReplenish(): boolean;
}

/** Options for createConcurrencyLimiter(). */
export interface ConcurrencyLimiterOptions {
  readonly permitLimit: number;
  readonly queueLimit?: number;
  readonly queueProcessingOrder?: RateLimitQueueProcessingOrder;
}

/** Options for createFixedWindowRateLimiter(). */
export interface FixedWindowRateLimiterOptions {
  readonly permitLimit: number;
  readonly windowMs: number;
  readonly queueLimit?: number;
  readonly queueProcessingOrder?: RateLimitQueueProcessingOrder;
  readonly autoReplenishment?: boolean;
  readonly timeProvider?: TimeProviderLike;
}

/** Options for createSlidingWindowRateLimiter(). */
export interface SlidingWindowRateLimiterOptions {
  readonly permitLimit: number;
  readonly windowMs: number;
  readonly segmentsPerWindow: number;
  readonly queueLimit?: number;
  readonly queueProcessingOrder?: RateLimitQueueProcessingOrder;
  readonly autoReplenishment?: boolean;
  readonly timeProvider?: TimeProviderLike;
}

/** Options for createTokenBucketRateLimiter(). */
export interface TokenBucketRateLimiterOptions {
  readonly tokenLimit: number;
  readonly tokensPerPeriod: number;
  readonly replenishmentPeriodMs: number;
  readonly queueLimit?: number;
  readonly queueProcessingOrder?: RateLimitQueueProcessingOrder;
  readonly autoReplenishment?: boolean;
  readonly timeProvider?: TimeProviderLike;
}

/** Options for createPartitionedRateLimiter(). */
export interface PartitionedRateLimiterOptions<TResource, TKey = TResource> {
  readonly getPartitionKey?: (resource: TResource) => TKey;
  readonly createLimiter: (key: TKey, resource: TResource) => RateLimiter;
  /** Maximum idle partition limiters retained before LRU eviction (default: 1024). */
  readonly maxPartitions?: number;
}
