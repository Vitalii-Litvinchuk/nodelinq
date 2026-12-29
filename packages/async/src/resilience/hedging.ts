/**
 * Hedging strategy supporting staggered (delayMs > 0), parallel (delayMs === 0),
 * and sequential fallback (delayMs < 0) speculative execution with losing-attempt cancellation.
 */

import { getSystemTimeProvider, type ITimer } from '@nodelinq/core/time';
import { subscribeAbort } from '../internal/abort-hub.ts';
import type {
  HedgingStrategyOptions,
  ResilienceContext,
  ResilienceOperation,
  ResilienceStrategy,
} from './contracts.ts';

/** Create a hedging resilience strategy racing speculative attempts. */
/* @__NO_SIDE_EFFECTS__ */
export function hedging<T = unknown>(options?: HedgingStrategyOptions<T>): ResilienceStrategy<T> {
  const maxHedgedAttempts = options?.maxHedgedAttempts ?? 2;
  const delayMs = options?.delayMs ?? 500;
  const tp = options?.timeProvider ?? getSystemTimeProvider();
  const shouldHandle = options?.shouldHandle ?? ((o) => o.error !== undefined);

  if (!Number.isSafeInteger(maxHedgedAttempts) || maxHedgedAttempts < 0) {
    throw new RangeError('maxHedgedAttempts must be a non-negative safe integer.');
  }

  return async (next: ResilienceOperation<T>, context: ResilienceContext): Promise<T> => {
    if (context.signal?.aborted) {
      throw context.signal.reason;
    }

    const totalAttempts = 1 + maxHedgedAttempts;

    // Fallback mode (delayMs < 0): sequential retry-like speculative chain without extra timers.
    if (delayMs < 0 || maxHedgedAttempts === 0) {
      let lastError: unknown;
      let hasLastError = false;
      let lastResult: T | undefined;
      for (let i = 0; i < totalAttempts; i++) {
        if (context.signal?.aborted) throw context.signal.reason;
        const attemptCtx: ResilienceContext = { ...context, attemptNumber: i };
        if (i > 0) {
          options?.onHedging?.({ attemptNumber: i, context: attemptCtx });
        }
        try {
          const val = i === 0 || options?.actionGenerator === undefined
            ? await next(attemptCtx)
            : await options.actionGenerator({ attemptNumber: i, context: attemptCtx });
          if (!shouldHandle({ result: val, context: attemptCtx }) || i === totalAttempts - 1) {
            return val;
          }
          lastResult = val;
          hasLastError = false;
        } catch (err) {
          lastError = err;
          hasLastError = true;
          if (!shouldHandle({ error: err, context: attemptCtx }) || i === totalAttempts - 1) {
            throw err;
          }
        }
      }
      if (hasLastError) throw lastError;
      return lastResult as T;
    }

    // Staggered (delayMs > 0) or instant parallel (delayMs === 0) race.
    const controllers: AbortController[] = [];
    const timers: ITimer[] = [];
    let cleanupParent: (() => void) | undefined;

    const cleanupAll = (winnerAc?: AbortController): void => {
      for (let i = 0; i < timers.length; i++) {
        timers[i]!.dispose();
      }
      timers.length = 0;
      cleanupParent?.();
      for (let i = 0; i < controllers.length; i++) {
        const ac = controllers[i]!;
        if (ac !== winnerAc && !ac.signal.aborted) {
          ac.abort(new Error('Hedging attempt cancelled because another attempt won.'));
        }
      }
    };

    return await new Promise<T>((resolve, reject) => {
      let settled = false;
      let launchedCount = 0;
      let completedCount = 0;
      let lastError: unknown;
      let hasLastError = false;
      let lastResult: T | undefined;
      let hedgeTimer: ITimer | undefined;

      if (context.signal !== undefined) {
        cleanupParent = subscribeAbort(context.signal, () => {
          if (settled) return;
          settled = true;
          cleanupAll();
          reject(context.signal!.reason);
        });
      }

      const launchAttempt = (idx: number): void => {
        if (settled || context.signal?.aborted) return;
        launchedCount++;
        const ac = new AbortController();
        controllers.push(ac);
        const attemptCtx: ResilienceContext = { ...context, attemptNumber: idx, signal: ac.signal };

        if (idx > 0) {
          options?.onHedging?.({ attemptNumber: idx, context: attemptCtx });
        }

        const runPromise = idx === 0 || options?.actionGenerator === undefined
          ? next(attemptCtx)
          : options.actionGenerator({ attemptNumber: idx, context: attemptCtx });

        runPromise.then(
          (val) => {
            completedCount++;
            if (settled) return;
            const handle = shouldHandle({ result: val, context: attemptCtx });
            if (!handle) {
              settled = true;
              cleanupAll(ac);
              resolve(val);
              return;
            }
            lastResult = val;
            hasLastError = false;
            if (launchedCount < totalAttempts) {
              scheduleNextImmediateOrStaggered();
            } else if (completedCount >= totalAttempts) {
              settled = true;
              cleanupAll();
              resolve(lastResult);
            }
          },
          (err) => {
            completedCount++;
            if (settled) return;
            const handle = shouldHandle({ error: err, context: attemptCtx });
            if (!handle) {
              settled = true;
              cleanupAll(ac);
              reject(err);
              return;
            }
            lastError = err;
            hasLastError = true;
            if (launchedCount < totalAttempts) {
              scheduleNextImmediateOrStaggered();
            } else if (completedCount >= totalAttempts) {
              settled = true;
              cleanupAll();
              reject(lastError);
            }
          },
        );
      };

      const scheduleNextStagger = (): void => {
        if (settled || launchedCount >= totalAttempts) return;
        if (delayMs === 0) {
          launchAttempt(launchedCount);
          scheduleNextStagger();
          return;
        }
        hedgeTimer = tp.createTimer(
          () => {
            hedgeTimer = undefined;
            if (settled || launchedCount >= totalAttempts) return;
            launchAttempt(launchedCount);
            scheduleNextStagger();
          },
          null,
          delayMs,
          0,
        );
        timers.push(hedgeTimer);
      };

      const scheduleNextImmediateOrStaggered = (): void => {
        if (delayMs > 0 && hedgeTimer !== undefined) {
          hedgeTimer.dispose();
          hedgeTimer = undefined;
          launchAttempt(launchedCount);
          scheduleNextStagger();
        }
      };

      launchAttempt(0);
      scheduleNextStagger();
    });
  };
}
