/**
 * Circuit breaker strategy with Uint32Array monotonic sampling buckets,
 * half-open single-probe gating, and manual isolation control.
 */

import { getSystemTimeProvider } from '@nodelinq/core/time';
import type {
  CircuitBreakerManualControl,
  CircuitBreakerState,
  CircuitBreakerStrategyOptions,
  ResilienceContext,
  ResilienceOperation,
  ResilienceStrategy,
} from './contracts.ts';
import { BrokenCircuitError, IsolatedCircuitError } from './errors.ts';

/** Create a circuit breaker strategy backed by monotonic sampling buckets. */
/* @__NO_SIDE_EFFECTS__ */
export function circuitBreaker<T = unknown>(
  options?: CircuitBreakerStrategyOptions<T>,
): ResilienceStrategy<T> {
  const failureRatioThreshold = options?.failureRatio ?? 0.1;
  const minimumThroughput = options?.minimumThroughput ?? 10;
  const samplingDurationMs = options?.samplingDurationMs ?? 30_000;
  const breakDurationMs = options?.breakDurationMs ?? 5_000;
  const bucketCount = options?.bucketCount ?? 10;
  const tp = options?.timeProvider ?? getSystemTimeProvider();
  const shouldHandle = options?.shouldHandle ?? ((o) => o.error !== undefined);

  if (failureRatioThreshold <= 0 || failureRatioThreshold > 1) {
    throw new RangeError('failureRatio must be in (0, 1].');
  }
  if (!Number.isSafeInteger(minimumThroughput) || minimumThroughput <= 0) {
    throw new RangeError('minimumThroughput must be a positive safe integer.');
  }
  if (!Number.isFinite(samplingDurationMs) || samplingDurationMs <= 0 || !Number.isFinite(breakDurationMs) || breakDurationMs <= 0) {
    throw new RangeError('samplingDurationMs and breakDurationMs must be positive.');
  }
  if (!Number.isSafeInteger(bucketCount) || bucketCount <= 0) {
    throw new RangeError('bucketCount must be a positive safe integer.');
  }

  const bucketDurationMs = samplingDurationMs / bucketCount;
  const successBuckets = new Uint32Array(bucketCount);
  const failureBuckets = new Uint32Array(bucketCount);
  let headBucket = 0;
  let totalSuccesses = 0;
  let totalFailures = 0;
  let lastBucketTs = tp.getTimestamp();

  let state: CircuitBreakerState = 'closed';
  let openedAtTs = 0;
  let halfOpenProbeInFlight = false;

  const advanceWindow = (): void => {
    const nowTs = tp.getTimestamp();
    const elapsed = tp.getElapsedTime(lastBucketTs, nowTs);
    if (elapsed < bucketDurationMs) {
      return;
    }
    const steps = Math.floor(elapsed / bucketDurationMs);
    if (steps >= bucketCount) {
      successBuckets.fill(0);
      failureBuckets.fill(0);
      totalSuccesses = 0;
      totalFailures = 0;
      headBucket = 0;
    } else {
      for (let i = 0; i < steps; i++) {
        headBucket = (headBucket + 1) % bucketCount;
        totalSuccesses -= successBuckets[headBucket]!;
        totalFailures -= failureBuckets[headBucket]!;
        successBuckets[headBucket] = 0;
        failureBuckets[headBucket] = 0;
      }
    }
    lastBucketTs = nowTs - ((elapsed % bucketDurationMs) * (tp.timestampFrequency / 1000));
  };

  const resetHealthWindow = (): void => {
    successBuckets.fill(0);
    failureBuckets.fill(0);
    totalSuccesses = 0;
    totalFailures = 0;
    headBucket = 0;
    lastBucketTs = tp.getTimestamp();
  };

  const refreshState = (context?: ResilienceContext): CircuitBreakerState => {
    if (state === 'open') {
      const openElapsed = tp.getElapsedTime(openedAtTs, tp.getTimestamp());
      if (openElapsed >= breakDurationMs) {
        state = 'halfOpen';
        halfOpenProbeInFlight = false;
        if (context !== undefined) {
          options?.onHalfOpened?.({ context });
        }
      }
    }
    return state;
  };

  const manualControl: CircuitBreakerManualControl = {
    isolate(): void {
      state = 'isolated';
      halfOpenProbeInFlight = false;
    },
    close(): void {
      state = 'closed';
      halfOpenProbeInFlight = false;
      resetHealthWindow();
    },
  };

  options?.attachControls?.({
    manualControl,
    stateProvider: () => refreshState(),
  });

  return async (next: ResilienceOperation<T>, context: ResilienceContext): Promise<T> => {
    const current = refreshState(context);
    if (current === 'isolated') {
      throw new IsolatedCircuitError();
    }
    if (current === 'open') {
      throw new BrokenCircuitError();
    }

    let isHalfOpenProbe = false;
    if (current === 'halfOpen') {
      if (halfOpenProbeInFlight) {
        throw new BrokenCircuitError();
      }
      halfOpenProbeInFlight = true;
      isHalfOpenProbe = true;
    }

    let error: unknown;
    let hasError = false;
    let result: T | undefined;

    try {
      result = await next(context);
    } catch (err) {
      hasError = true;
      error = err;
    }

    const badOutcome = hasError
      ? shouldHandle({ error, context })
      : shouldHandle({ result, context });

    if (isHalfOpenProbe) {
      halfOpenProbeInFlight = false;
      if (state === 'isolated') {
        if (hasError) throw error;
        return result as T;
      }
      if (badOutcome) {
        state = 'open';
        openedAtTs = tp.getTimestamp();
        options?.onOpened?.({ error, breakDurationMs, context });
      } else {
        state = 'closed';
        resetHealthWindow();
        options?.onClosed?.({ context });
      }
      if (hasError) throw error;
      return result as T;
    }

    if (state === 'closed') {
      advanceWindow();
      if (badOutcome) {
        failureBuckets[headBucket]!++;
        totalFailures++;
        const throughput = totalSuccesses + totalFailures;
        if (throughput >= minimumThroughput && totalFailures / throughput >= failureRatioThreshold) {
          state = 'open';
          openedAtTs = tp.getTimestamp();
          options?.onOpened?.({ error, breakDurationMs, context });
        }
      } else {
        successBuckets[headBucket]!++;
        totalSuccesses++;
      }
    }

    if (hasError) throw error;
    return result as T;
  };
}
