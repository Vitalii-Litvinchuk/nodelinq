/**
 * Time-budget strategy using local AbortController + TimeProvider.createTimer()
 * (never AbortSignal.timeout()), ensuring zero dangling timers and immediate cancellation propagation.
 */

import { getSystemTimeProvider, type ITimer } from '@nodelinq/core/time';
import { subscribeAbort } from '../internal/abort-hub.ts';
import type {
  ResilienceContext,
  ResilienceOperation,
  ResilienceStrategy,
  TimeoutStrategyOptions,
} from './contracts.ts';
import { TimeoutRejectedError } from './errors.ts';

/** Create a timeout resilience strategy enforcing timeoutMs via TimeProvider. */
/* @__NO_SIDE_EFFECTS__ */
export function timeout<T = unknown>(options: TimeoutStrategyOptions): ResilienceStrategy<T> {
  const timeoutMs = options.timeoutMs;
  const tp = options.timeProvider ?? getSystemTimeProvider();
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new RangeError('timeoutMs must be positive.');
  }

  return async (next: ResilienceOperation<T>, context: ResilienceContext): Promise<T> => {
    if (context.signal?.aborted) {
      throw context.signal.reason;
    }

    const localAc = new AbortController();
    let timedOut = false;
    let timer: ITimer | undefined;
    let cleanupParent: (() => void) | undefined;

    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      if (context.signal !== undefined) {
        cleanupParent = subscribeAbort(context.signal, () => {
          if (!localAc.signal.aborted) {
            localAc.abort(context.signal!.reason);
            reject(context.signal!.reason);
          }
        });
      }

      timer = tp.createTimer(
        () => {
          timedOut = true;
          const err = new TimeoutRejectedError(timeoutMs);
          options.onTimeout?.({ timeoutMs, context });
          localAc.abort(err);
          reject(err);
        },
        null,
        timeoutMs,
        0,
      );
    });

    try {
      return await Promise.race([
        next({ ...context, signal: localAc.signal }),
        timeoutPromise,
      ]);
    } catch (err) {
      if (timedOut) {
        throw err instanceof TimeoutRejectedError ? err : new TimeoutRejectedError(timeoutMs);
      }
      throw err;
    } finally {
      timer?.dispose();
      cleanupParent?.();
    }
  };
}
