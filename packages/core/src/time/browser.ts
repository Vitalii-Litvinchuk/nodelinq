/**
 * Browser condition entry point for @nodelinq/core/time (zero node:* references).
 */

import type { DelayOptions, ITimer, TimeProvider, TimerOptions } from './contracts.ts';
import { createNativeTimer, createProviderDelay } from './shared.ts';

export type { DelayOptions, ITimer, TimeProvider, TimeProviderLike, TimerOptions } from './contracts.ts';
export { ASYNC_DISPOSE_SYMBOL, DISPOSE_SYMBOL } from './dispose-symbols.ts';

let cachedBrowserProvider: TimeProvider | undefined;

/** Return the lazy singleton browser TimeProvider backed by Date.now() & performance.now(). */
/* @__NO_SIDE_EFFECTS__ */
export function getSystemTimeProvider(): TimeProvider {
  if (cachedBrowserProvider !== undefined) {
    return cachedBrowserProvider;
  }
  const hasPerf = typeof performance !== 'undefined' && typeof performance.now === 'function';
  const provider: TimeProvider = {
    getUtcNow(): number {
      return Date.now();
    },
    getTimestamp(): number {
      return hasPerf ? performance.now() : Date.now();
    },
    timestampFrequency: 1000,
    getElapsedTime(startTimestamp: number, endTimestamp?: number): number {
      const end = endTimestamp ?? provider.getTimestamp();
      return end - startTimestamp;
    },
    createTimer(
      callback: (state: unknown) => void,
      state: unknown,
      dueTimeMs: number,
      periodMs: number,
      _options?: TimerOptions,
    ): ITimer {
      return createNativeTimer(callback, state, dueTimeMs, periodMs, false);
    },
    delay(delayMs: number, options?: DelayOptions): Promise<void> {
      return createProviderDelay(getSystemTimeProvider, delayMs, options);
    },
  };
  cachedBrowserProvider = provider;
  return provider;
}

/** Asynchronous delay using the browser SystemTimeProvider or injected TimeProviderLike. */
export function delay(delayMs: number, options?: DelayOptions): Promise<void> {
  return createProviderDelay(getSystemTimeProvider, delayMs, options);
}
