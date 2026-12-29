/**
 * Contracts for @nodelinq/async/timers (PeriodicTimer .NET 6/8 semantics).
 */

import type { TimeProviderLike } from '@nodelinq/core/time';

export interface PeriodicTimerOptions {
  readonly timeProvider?: TimeProviderLike;
  /** On Node.js, unrefs the timer handle so idle waits do not block process exit. */
  readonly unref?: boolean;
}

export interface PeriodicTimer {
  /** Current tick period in milliseconds; updating reschedules cleanly without resetting an active tick. */
  period: number;
  waitForNextTickAsync(signal?: AbortSignal): Promise<boolean>;
  dispose(): void;
  [Symbol.dispose](): void;
}
