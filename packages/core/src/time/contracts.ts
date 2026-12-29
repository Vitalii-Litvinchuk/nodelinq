/**
 * Structural TimeProvider, ITimer, and Delay contracts (.NET 8+ semantics, Temporal-free).
 */

export interface TimerOptions {
  /** On Node.js, unrefs the underlying timer so it does not keep the event loop alive. */
  readonly unref?: boolean;
}

export interface DelayOptions {
  readonly signal?: AbortSignal;
  readonly timeProvider?: TimeProviderLike;
}

export interface ITimer {
  change(dueTimeMs: number, periodMs: number): boolean;
  dispose(): void;
  [Symbol.dispose](): void;
}

/** Duck-typed clock contract avoiding runtime coupling between @nodelinq/* packages. */
export interface TimeProviderLike {
  getUtcNow(): number;
  getTimestamp(): number;
  readonly timestampFrequency: number;
  getElapsedTime(startTimestamp: number, endTimestamp?: number): number;
  createTimer(
    callback: (state: unknown) => void,
    state: unknown,
    dueTimeMs: number,
    periodMs: number,
    options?: TimerOptions,
  ): ITimer;
  delay(delayMs: number, options?: DelayOptions): Promise<void>;
}

export interface TimeProvider extends TimeProviderLike {}
