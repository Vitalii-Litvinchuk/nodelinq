/**
 * Shared timer segmentation (> 24.8-day 32-bit timeout guard) and abort-safe delay helper.
 */

import type { DelayOptions, ITimer, TimeProviderLike } from './contracts.ts';
import { DISPOSE_SYMBOL } from './dispose-symbols.ts';

export const MAX_TIMEOUT_MS = 0x7fffffff;

export interface TimerHandle {
  readonly unref?: () => unknown;
}

/** Attach `[Symbol.dispose]` on instance without computed class keys that hinder tree-shaking. */
/* @__NO_SIDE_EFFECTS__ */
export function attachDisposeMethod<T extends object>(target: T, disposeFn: () => void): T {
  Object.defineProperty(target, DISPOSE_SYMBOL, {
    value: disposeFn,
    configurable: true,
    writable: true,
  });
  return target;
}

/** Build a segmented ITimer over global setTimeout/clearTimeout (works on Node & Browser). */
/* @__NO_SIDE_EFFECTS__ */
export function createNativeTimer(
  callback: (state: unknown) => void,
  state: unknown,
  dueTimeMs: number,
  periodMs: number,
  shouldUnref: boolean,
): ITimer {
  let handle: TimerHandle | undefined;
  let disposed = false;
  let currentPeriod = periodMs;
  let generation = 0;

  const clearCurrent = (): void => {
    if (handle !== undefined) {
      globalThis.clearTimeout(handle as unknown as ReturnType<typeof setTimeout>);
      handle = undefined;
    }
  };

  const scheduleAfter = (delayMs: number, expectedGen: number, isPeriodStep: boolean): void => {
    if (disposed || expectedGen !== generation) {
      return;
    }
    if (!Number.isFinite(delayMs) || delayMs < 0) {
      return;
    }
    const clamped = Math.max(0, Math.min(delayMs, MAX_TIMEOUT_MS));
    const remaining = delayMs - clamped;

    const rawHandle = globalThis.setTimeout(() => {
      handle = undefined;
      if (disposed || expectedGen !== generation) {
        return;
      }
      if (remaining > 0) {
        scheduleAfter(remaining, expectedGen, isPeriodStep);
        return;
      }
      if (Number.isFinite(currentPeriod) && currentPeriod > 0) {
        scheduleAfter(currentPeriod, expectedGen, true);
      }
      callback(state);
    }, clamped) as unknown as TimerHandle;

    if (shouldUnref && typeof rawHandle.unref === 'function') {
      rawHandle.unref();
    }
    handle = rawHandle;
  };

  const dispose = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;
    generation++;
    clearCurrent();
  };

  const timer = {
    change(nextDueMs: number, nextPeriodMs: number): boolean {
      if (disposed) {
        return false;
      }
      generation++;
      clearCurrent();
      currentPeriod = nextPeriodMs;
      scheduleAfter(nextDueMs, generation, false);
      return true;
    },
    dispose,
  } as ITimer;

  attachDisposeMethod(timer, dispose);

  if (Number.isFinite(dueTimeMs) && dueTimeMs >= 0) {
    scheduleAfter(dueTimeMs, generation, false);
  }
  return timer;
}

/** Implement abort-safe delay(ms) over any TimeProviderLike with listener cleanup in finally. */
export function createProviderDelay(
  defaultProvider: () => TimeProviderLike,
  delayMs: number,
  options?: DelayOptions,
): Promise<void> {
  const signal = options?.signal;
  if (signal?.aborted) {
    return Promise.reject(signal.reason);
  }
  if (delayMs < 0 && Number.isFinite(delayMs)) {
    return Promise.reject(new RangeError('delayMs must be non-negative or Infinity (-1 to disable is invalid for delay).'));
  }
  if (delayMs === 0) {
    return Promise.resolve();
  }

  const provider = options?.timeProvider ?? defaultProvider();
  return new Promise<void>((resolve, reject) => {
    let timer: ITimer | undefined;
    let settled = false;

    const cleanup = (): void => {
      if (signal !== undefined) {
        signal.removeEventListener('abort', onAbort);
      }
      if (timer !== undefined) {
        timer.dispose();
        timer = undefined;
      }
    };

    const onAbort = (): void => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(signal?.reason);
    };

    if (signal !== undefined) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    if (!Number.isFinite(delayMs)) {
      return;
    }

    timer = provider.createTimer(
      () => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve();
      },
      undefined,
      delayMs,
      -1,
    );
  });
}
