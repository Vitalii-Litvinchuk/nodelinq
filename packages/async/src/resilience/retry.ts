/**
 * Retry resilience strategy honoring AbortSignal, DecorrelatedJitterBackoffV2, and TimeProvider.
 */

import { delay, getSystemTimeProvider } from '@nodelinq/core/time';
import type {
  ResilienceContext,
  ResilienceOperation,
  ResilienceStrategy,
  RetryStrategyOptions,
} from './contracts.ts';
import { computeBackoffDelayMs } from './jitter.ts';

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

/** Create a retry resilience strategy. */
/* @__NO_SIDE_EFFECTS__ */
export function retry<T = unknown>(options?: RetryStrategyOptions<T>): ResilienceStrategy<T> {
  const maxRetries = options?.maxRetryAttempts ?? 3;
  const backoffType = options?.backoffType ?? 'decorrelatedJitterV2';
  const baseDelayMs = options?.delayMs ?? 200;
  const maxDelayMs = options?.maxDelayMs ?? Number.POSITIVE_INFINITY;
  const useJitter = options?.useJitter !== false;
  const tp = options?.timeProvider ?? getSystemTimeProvider();
  const rng = options?.random ?? Math.random;
  const shouldHandle = options?.shouldHandle ?? ((o) => o.error !== undefined);

  if (!Number.isSafeInteger(maxRetries) || maxRetries < 0) {
    throw new RangeError('maxRetryAttempts must be a non-negative safe integer.');
  }

  return async (next: ResilienceOperation<T>, context: ResilienceContext): Promise<T> => {
    const jitterState = { value: 0 };

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (context.signal?.aborted) {
        throw context.signal.reason;
      }
      const attemptCtx: ResilienceContext = { ...context, attemptNumber: attempt };

      let error: unknown;
      let hasError = false;
      let result: T | undefined;

      try {
        result = await next(attemptCtx);
      } catch (err) {
        hasError = true;
        error = err;
      }

      // Never retry if caller's AbortSignal caused cancellation
      if (context.signal?.aborted || (hasError && isAbortError(error) && context.signal !== undefined)) {
        if (hasError) throw error;
        throw context.signal.reason;
      }

      const handle = hasError
        ? shouldHandle({ error, context: attemptCtx })
        : shouldHandle({ result, context: attemptCtx });

      if (!handle || attempt >= maxRetries) {
        if (hasError) throw error;
        return result as T;
      }

      const waitMs = computeBackoffDelayMs(
        backoffType,
        attempt,
        baseDelayMs,
        maxDelayMs,
        useJitter,
        jitterState,
        rng,
      );

      await options?.onRetry?.({
        attempt,
        delayMs: waitMs,
        error: hasError ? error : undefined,
        result: hasError ? undefined : result,
        context: attemptCtx,
      });

      if (waitMs > 0) {
        await delay(waitMs, { timeProvider: tp, signal: context.signal });
      }
    }

    throw new Error('Unreachable retry termination.');
  };
}
