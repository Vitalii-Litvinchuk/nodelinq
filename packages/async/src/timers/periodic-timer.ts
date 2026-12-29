/**
 * Drift-free PeriodicTimer implementation over any TimeProviderLike.
 * - Single-consumer model (concurrent waiters throw).
 * - Coalesces missed ticks (`signaled` flag) without catch-up queues.
 * - Changing `period` preserves any pending unconsumed tick.
 * - `dispose()` resolves pending waiter with `false`; `AbortSignal` rejects with `signal.reason`.
 */

import type { ITimer, TimeProviderLike } from '@nodelinq/core/time';
import { subscribeAbort } from '../internal/abort-hub.ts';
import type { PeriodicTimer, PeriodicTimerOptions } from './contracts.ts';

const DISPOSE_SYMBOL: symbol = /* @__PURE__ */ (() => {
  const s = Symbol as unknown as { readonly dispose?: symbol; for(k: string): symbol };
  return s.dispose ?? s.for('Symbol.dispose');
})();

/** Build a PeriodicTimer wired to a specific TimeProvider factory. */
/* @__NO_SIDE_EFFECTS__ */
export function createPeriodicTimerWithProvider(
  getDefaultProvider: () => TimeProviderLike,
  periodMs: number,
  options?: PeriodicTimerOptions,
): PeriodicTimer {
  if (!Number.isFinite(periodMs) || periodMs <= 0) {
    throw new RangeError('PeriodicTimer periodMs must be a positive finite number.');
  }

  const provider = options?.timeProvider ?? getDefaultProvider();
  const shouldUnref = options?.unref === true;

  let currentPeriod = periodMs;
  let disposed = false;
  let signaled = false;

  let waiting: {
    readonly resolve: (ok: boolean) => void;
    readonly reject: (err?: unknown) => void;
    readonly cleanupAbort?: () => void;
  } | undefined;

  const timerHandle: ITimer = provider.createTimer(
    () => {
      if (disposed) return;
      if (waiting !== undefined) {
        const w = waiting;
        waiting = undefined;
        w.cleanupAbort?.();
        w.resolve(true);
      } else {
        signaled = true;
      }
    },
    undefined,
    periodMs,
    periodMs,
    { unref: shouldUnref },
  );

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    signaled = false;
    timerHandle.dispose();
    if (waiting !== undefined) {
      const w = waiting;
      waiting = undefined;
      w.cleanupAbort?.();
      w.resolve(false);
    }
  };

  const api: PeriodicTimer = {
    get period(): number {
      return currentPeriod;
    },
    set period(nextMs: number) {
      if (!Number.isFinite(nextMs) || nextMs <= 0) {
        throw new RangeError('PeriodicTimer period must be a positive finite number.');
      }
      currentPeriod = nextMs;
      if (!disposed) {
        timerHandle.change(nextMs, nextMs);
      }
    },
    waitForNextTickAsync(signal?: AbortSignal): Promise<boolean> {
      if (waiting !== undefined) {
        throw new Error('PeriodicTimer supports only one concurrent waitForNextTickAsync() consumer.');
      }
      if (signal?.aborted) {
        return Promise.reject(signal.reason);
      }
      if (disposed) {
        return Promise.resolve(false);
      }
      if (signaled) {
        signaled = false;
        return Promise.resolve(true);
      }

      return new Promise<boolean>((resolve, reject) => {
        const cleanupAbort =
          signal !== undefined
            ? subscribeAbort(signal, () => {
                if (waiting !== undefined && waiting.resolve === resolve) {
                  waiting = undefined;
                  reject(signal.reason);
                }
              })
            : undefined;
        waiting = { resolve, reject, cleanupAbort };
      });
    },
    dispose,
  } as PeriodicTimer;

  Object.defineProperty(api, DISPOSE_SYMBOL, {
    value: dispose,
    configurable: true,
    writable: true,
  });

  return api;
}
