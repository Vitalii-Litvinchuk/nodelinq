/**
 * Node.js entry point for @nodelinq/async/resilience with lazy AsyncLocalStorage context propagation.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import type {
  ResilienceContext,
  ResilienceOperation,
  ResiliencePipeline,
  ResilienceStrategy,
} from './contracts.ts';
import { createResiliencePipeline as createBasePipeline } from './pipeline.ts';

let contextStore: AsyncLocalStorage<ResilienceContext> | undefined;

function getStore(): AsyncLocalStorage<ResilienceContext> {
  if (contextStore === undefined) {
    contextStore = new AsyncLocalStorage<ResilienceContext>();
  }
  return contextStore;
}

/** Read the currently active ResilienceContext propagated by execute() in Node.js. */
/* @__NO_SIDE_EFFECTS__ */
export function getActiveResilienceContext(): ResilienceContext | undefined {
  return contextStore?.getStore();
}

/** Compose strategies into a ResiliencePipeline with AsyncLocalStorage context propagation. */
/* @__NO_SIDE_EFFECTS__ */
export function createResiliencePipeline<T = unknown>(
  ...strategies: ReadonlyArray<ResilienceStrategy<T>>
): ResiliencePipeline<T> {
  const base = createBasePipeline<T>(...strategies);
  return {
    execute<R extends T = T>(operation: ResilienceOperation<R>, context?: ResilienceContext): Promise<R> {
      const ctx = context ?? getActiveResilienceContext() ?? {};
      return getStore().run(ctx, () => base.execute(operation, ctx));
    },
  };
}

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
