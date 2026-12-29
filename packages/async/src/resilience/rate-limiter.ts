/**
 * Rate limiter resilience strategy adapter over structural RateLimiterLike (0-byte coupling to rate-limiting/).
 */

import type {
  RateLimiterLike,
  RateLimiterStrategyOptions,
  RateLimitLeaseLike,
  ResilienceContext,
  ResilienceOperation,
  ResilienceStrategy,
} from './contracts.ts';
import { RateLimitRejectedError } from './errors.ts';

/** Wrap any structural RateLimiterLike as a composable resilience strategy. */
/* @__NO_SIDE_EFFECTS__ */
export function rateLimiter<T = unknown>(
  limiterOrOptions: RateLimiterLike | RateLimiterStrategyOptions,
): ResilienceStrategy<T> {
  const opts: RateLimiterStrategyOptions = 'limiter' in limiterOrOptions
    ? limiterOrOptions
    : { limiter: limiterOrOptions };
  const permitCount = opts.permitCount ?? 1;

  return async (next: ResilienceOperation<T>, context: ResilienceContext): Promise<T> => {
    const lease: RateLimitLeaseLike = await opts.limiter.acquireAsync(permitCount, context.signal);
    if (!lease.isAcquired) {
      lease.dispose();
      throw new RateLimitRejectedError(lease.retryAfterMs);
    }
    try {
      return await next(context);
    } finally {
      lease.dispose();
    }
  };
}
