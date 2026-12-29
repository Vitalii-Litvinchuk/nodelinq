/**
 * Browser-safe tree-shakeable entry point for @nodelinq/async/resilience (0 node:* imports).
 */

import type { ResilienceContext } from './contracts.ts';

/** Always returns undefined in browser builds where AsyncLocalStorage is absent. */
/* @__NO_SIDE_EFFECTS__ */
export function getActiveResilienceContext(): ResilienceContext | undefined {
  return undefined;
}

export { createResiliencePipeline } from './pipeline.ts';
export { retry } from './retry.ts';
export { circuitBreaker } from './circuit-breaker.ts';
export { timeout } from './timeout.ts';
export { hedging } from './hedging.ts';
export { fallback } from './fallback.ts';
export { rateLimiter } from './rate-limiter.ts';
export {
  BrokenCircuitError,
  IsolatedCircuitError,
  RateLimitRejectedError,
  RESILIENCE_MESSAGES,
  TimeoutRejectedError,
} from './errors.ts';
export type {
  CircuitBreakerManualControl,
  CircuitBreakerState,
  CircuitBreakerStrategyOptions,
  FallbackStrategyOptions,
  HedgingStrategyOptions,
  RateLimiterLike,
  RateLimiterStrategyOptions,
  RateLimitLeaseLike,
  ResilienceContext,
  ResilienceOperation,
  ResilienceOutcomePredicate,
  ResiliencePipeline,
  ResilienceStrategy,
  RetryBackoffType,
  RetryStrategyOptions,
  TimeoutStrategyOptions,
} from './contracts.ts';
