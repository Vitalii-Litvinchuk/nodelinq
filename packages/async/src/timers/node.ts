/**
 * Node.js condition entry point for @nodelinq/async/timers with optional `{ unref: true }`.
 */

import { getSystemTimeProvider } from '@nodelinq/core/time';
import type { PeriodicTimer, PeriodicTimerOptions } from './contracts.ts';
import { createPeriodicTimerWithProvider } from './periodic-timer.ts';

export type { PeriodicTimer, PeriodicTimerOptions } from './contracts.ts';

/** Create a drift-free PeriodicTimer backed by Node.js SystemTimeProvider or injected clock. */
/* @__NO_SIDE_EFFECTS__ */
export function createPeriodicTimer(periodMs: number, options?: PeriodicTimerOptions): PeriodicTimer {
  return createPeriodicTimerWithProvider(getSystemTimeProvider, periodMs, options);
}
