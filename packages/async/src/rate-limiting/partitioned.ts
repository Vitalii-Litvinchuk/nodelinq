/**
 * Partitioned rate limiter isolating budgets per partition key with bounded LRU eviction.
 */

import { DISPOSE_SYMBOL } from '@nodelinq/core/time';
import type { PartitionedRateLimiterOptions, RateLimiter, RateLimitLease } from './contracts.ts';
import { REJECTED_LEASE } from './lease.ts';

const DEFAULT_MAX_PARTITIONS = 1024;

/** Partitioned rate limiter facade keyed by TResource. */
export interface PartitionedRateLimiter<TResource> {
  readonly partitionCount: number;
  attemptAcquire(resource: TResource, permitCount?: number): RateLimitLease;
  acquireAsync(resource: TResource, permitCount?: number, signal?: AbortSignal): Promise<RateLimitLease>;
  dispose(): void;
  [DISPOSE_SYMBOL](): void;
}

/** Create a partitioned rate limiter with bounded LRU eviction of oldest partitions. */
/* @__NO_SIDE_EFFECTS__ */
export function createPartitionedRateLimiter<TResource, TKey = TResource>(
  options: PartitionedRateLimiterOptions<TResource, TKey>,
): PartitionedRateLimiter<TResource> {
  const maxPartitions = options.maxPartitions ?? DEFAULT_MAX_PARTITIONS;
  if (!Number.isSafeInteger(maxPartitions) || maxPartitions <= 0) {
    throw new RangeError('maxPartitions must be a positive safe integer.');
  }

  const getKey = options.getPartitionKey ?? ((r: TResource): TKey => r as unknown as TKey);
  const partitions = new Map<TKey, RateLimiter>();
  let disposed = false;

  const getOrCreateLimiter = (resource: TResource): RateLimiter => {
    const key = getKey(resource);
    const existing = partitions.get(key);
    if (existing !== undefined) {
      // Refresh LRU insertion order on access
      partitions.delete(key);
      partitions.set(key, existing);
      return existing;
    }

    if (partitions.size >= maxPartitions) {
      const oldestKey = partitions.keys().next().value as TKey;
      const oldest = partitions.get(oldestKey);
      partitions.delete(oldestKey);
      oldest?.dispose();
    }

    const created = options.createLimiter(key, resource);
    partitions.set(key, created);
    return created;
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    for (const limiter of partitions.values()) {
      limiter.dispose();
    }
    partitions.clear();
  };

  return {
    get partitionCount(): number {
      return partitions.size;
    },
    attemptAcquire(resource: TResource, permitCount?: number): RateLimitLease {
      if (disposed) return REJECTED_LEASE;
      return getOrCreateLimiter(resource).attemptAcquire(permitCount);
    },
    acquireAsync(resource: TResource, permitCount?: number, signal?: AbortSignal): Promise<RateLimitLease> {
      if (disposed) return Promise.resolve(REJECTED_LEASE);
      return getOrCreateLimiter(resource).acquireAsync(permitCount, signal);
    },
    dispose,
    [DISPOSE_SYMBOL]: dispose,
  };
}
