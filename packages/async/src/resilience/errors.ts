/**
 * Resilience error classes and English message catalog.
 */

export const RESILIENCE_MESSAGES = /* @__PURE__ */ Object.freeze({
  brokenCircuit: 'The circuit is now open and is not allowing calls.',
  isolatedCircuit: 'The circuit has been manually isolated and is not allowing calls.',
  timeoutRejected: (ms: number): string => `Operation timed out after ${String(ms)} ms.`,
  rateLimitRejected: (retryAfterMs?: number): string =>
    retryAfterMs !== undefined
      ? `Rate limit lease rejected; retry after ${String(retryAfterMs)} ms.`
      : 'Rate limit lease rejected.',
});

/** Error thrown when a circuit breaker is in the 'open' state. */
export class BrokenCircuitError extends Error {
  constructor(message: string = RESILIENCE_MESSAGES.brokenCircuit) {
    super(message);
    this.name = 'BrokenCircuitError';
  }
}

/** Error thrown when a circuit breaker is manually held in the 'isolated' state. */
export class IsolatedCircuitError extends Error {
  constructor(message: string = RESILIENCE_MESSAGES.isolatedCircuit) {
    super(message);
    this.name = 'IsolatedCircuitError';
  }
}

/** Error thrown when timeout() strategy cancels an overdue execution. */
export class TimeoutRejectedError extends Error {
  readonly timeoutMs: number;

  constructor(timeoutMs: number) {
    super(RESILIENCE_MESSAGES.timeoutRejected(timeoutMs));
    this.name = 'TimeoutRejectedError';
    this.timeoutMs = timeoutMs;
  }
}

/** Error thrown when rateLimiter() fails to acquire a permit lease. */
export class RateLimitRejectedError extends Error {
  readonly retryAfterMs: number | undefined;

  constructor(retryAfterMs?: number) {
    super(RESILIENCE_MESSAGES.rateLimitRejected(retryAfterMs));
    this.name = 'RateLimitRejectedError';
    this.retryAfterMs = retryAfterMs;
  }
}
