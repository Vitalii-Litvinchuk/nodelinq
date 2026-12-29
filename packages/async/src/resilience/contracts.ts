/**
 * Public contracts for @nodelinq/async/resilience (functional Polly v8-aligned strategies).
 */

import type { TimeProviderLike } from '@nodelinq/core/time';

/** Immutable execution context propagated through resilience pipelines. */
export interface ResilienceContext {
  readonly operationKey?: string;
  readonly attemptNumber?: number;
  readonly signal?: AbortSignal;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

/** Async operation executed inside a resilience pipeline. */
export type ResilienceOperation<T> = (context: ResilienceContext) => Promise<T>;

/** Composable functional resilience middleware strategy. */
export type ResilienceStrategy<T = unknown> = (
  next: ResilienceOperation<T>,
  context: ResilienceContext,
) => Promise<T>;

/** Executed resilience pipeline contract. */
export interface ResiliencePipeline<T = unknown> {
  execute<R extends T = T>(operation: ResilienceOperation<R>, context?: ResilienceContext): Promise<R>;
}

/** Predicate matching errors or undesirable outcomes that should trigger handling. */
export type ResilienceOutcomePredicate<T = unknown> = (outcome: {
  readonly error?: unknown;
  readonly result?: T;
  readonly context: ResilienceContext;
}) => boolean;

/** Structural duck-type compatible with @nodelinq/async/rate-limiting RateLimitLease. */
export interface RateLimitLeaseLike {
  readonly isAcquired: boolean;
  readonly retryAfterMs?: number;
  dispose(): void;
}

/** Structural duck-type compatible with @nodelinq/async/rate-limiting RateLimiter. */
export interface RateLimiterLike {
  attemptAcquire(permitCount?: number): RateLimitLeaseLike;
  acquireAsync(permitCount?: number, signal?: AbortSignal): Promise<RateLimitLeaseLike>;
}

/** Supported backoff distributions for retry(). */
export type RetryBackoffType = 'constant' | 'linear' | 'exponential' | 'decorrelatedJitterV2';

/** Configuration for retry() strategy. */
export interface RetryStrategyOptions<T = unknown> {
  readonly maxRetryAttempts?: number;
  readonly backoffType?: RetryBackoffType;
  readonly delayMs?: number;
  readonly maxDelayMs?: number;
  readonly useJitter?: boolean;
  readonly timeProvider?: TimeProviderLike;
  readonly random?: () => number;
  readonly shouldHandle?: ResilienceOutcomePredicate<T>;
  readonly onRetry?: (info: {
    readonly attempt: number;
    readonly delayMs: number;
    readonly error?: unknown;
    readonly result?: T;
    readonly context: ResilienceContext;
  }) => void | Promise<void>;
}

/** Circuit breaker lifecycle states. */
export type CircuitBreakerState = 'closed' | 'open' | 'halfOpen' | 'isolated';

/** Manual isolation controls bound to a circuitBreaker() strategy. */
export interface CircuitBreakerManualControl {
  isolate(): void;
  close(): void;
}

/** Configuration for circuitBreaker() strategy. */
export interface CircuitBreakerStrategyOptions<T = unknown> {
  readonly failureRatio?: number;
  readonly minimumThroughput?: number;
  readonly samplingDurationMs?: number;
  readonly breakDurationMs?: number;
  readonly bucketCount?: number;
  readonly timeProvider?: TimeProviderLike;
  readonly shouldHandle?: ResilienceOutcomePredicate<T>;
  readonly onOpened?: (info: { readonly error?: unknown; readonly breakDurationMs: number; readonly context: ResilienceContext }) => void;
  readonly onClosed?: (info: { readonly context: ResilienceContext }) => void;
  readonly onHalfOpened?: (info: { readonly context: ResilienceContext }) => void;
  readonly attachControls?: (controls: {
    readonly manualControl: CircuitBreakerManualControl;
    readonly stateProvider: () => CircuitBreakerState;
  }) => void;
}

/** Configuration for timeout() strategy. */
export interface TimeoutStrategyOptions {
  readonly timeoutMs: number;
  readonly timeProvider?: TimeProviderLike;
  readonly onTimeout?: (info: { readonly timeoutMs: number; readonly context: ResilienceContext }) => void;
}

/** Configuration for hedging() strategy. */
export interface HedgingStrategyOptions<T = unknown> {
  readonly maxHedgedAttempts?: number;
  readonly delayMs?: number;
  readonly timeProvider?: TimeProviderLike;
  readonly shouldHandle?: ResilienceOutcomePredicate<T>;
  readonly actionGenerator?: (info: {
    readonly attemptNumber: number;
    readonly context: ResilienceContext;
  }) => Promise<T>;
  readonly onHedging?: (info: { readonly attemptNumber: number; readonly context: ResilienceContext }) => void;
}

/** Configuration for fallback() strategy. */
export interface FallbackStrategyOptions<T = unknown> {
  readonly shouldHandle?: ResilienceOutcomePredicate<T>;
  readonly fallbackAction: (outcome: {
    readonly error?: unknown;
    readonly result?: T;
    readonly context: ResilienceContext;
  }) => Promise<T> | T;
  readonly onFallback?: (info: { readonly error?: unknown; readonly result?: T; readonly context: ResilienceContext }) => void;
}

/** Configuration for rateLimiter() strategy wrapping any RateLimiterLike. */
export interface RateLimiterStrategyOptions {
  readonly limiter: RateLimiterLike;
  readonly permitCount?: number;
  readonly acquireTimeoutMs?: number;
  readonly timeProvider?: TimeProviderLike;
}
