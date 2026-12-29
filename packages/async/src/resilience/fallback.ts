/**
 * Fallback resilience strategy recovering handled faults or undesirable results cleanly.
 */

import type {
  FallbackStrategyOptions,
  ResilienceContext,
  ResilienceOperation,
  ResilienceStrategy,
} from './contracts.ts';

/** Create a fallback resilience strategy. */
/* @__NO_SIDE_EFFECTS__ */
export function fallback<T = unknown>(options: FallbackStrategyOptions<T>): ResilienceStrategy<T> {
  const shouldHandle = options.shouldHandle ?? ((o) => o.error !== undefined);

  return async (next: ResilienceOperation<T>, context: ResilienceContext): Promise<T> => {
    try {
      const result = await next(context);
      if (shouldHandle({ result, context })) {
        options.onFallback?.({ result, context });
        return await options.fallbackAction({ result, context });
      }
      return result;
    } catch (error) {
      if (shouldHandle({ error, context })) {
        options.onFallback?.({ error, context });
        return await options.fallbackAction({ error, context });
      }
      throw error;
    }
  };
}
