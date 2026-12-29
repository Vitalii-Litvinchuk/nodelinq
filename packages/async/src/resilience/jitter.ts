/**
 * Retry backoff calculation including Polly v8's DecorrelatedJitterBackoffV2
 * (pFactor = 4.0, rpScalingFactor = 1 / 1.4).
 */

import type { RetryBackoffType } from './contracts.ts';

const P_FACTOR = 4.0;
const RP_SCALING_FACTOR = 1 / 1.4;

/** Stateful delay generator supporting DecorrelatedJitterBackoffV2 across retry attempts. */
/* @__NO_SIDE_EFFECTS__ */
export function computeBackoffDelayMs(
  backoffType: RetryBackoffType,
  attemptZeroBased: number,
  baseDelayMs: number,
  maxDelayMs: number,
  useJitter: boolean,
  prevValueState: { value: number },
  random: () => number,
): number {
  let computed: number;
  switch (backoffType) {
    case 'constant':
      computed = baseDelayMs;
      if (useJitter) {
        computed *= 0.5 + random() * 0.5;
      }
      break;
    case 'linear':
      computed = baseDelayMs * (attemptZeroBased + 1);
      if (useJitter) {
        computed *= 0.5 + random() * 0.5;
      }
      break;
    case 'exponential':
      computed = baseDelayMs * 2 ** attemptZeroBased;
      if (useJitter) {
        computed *= 0.5 + random() * 0.5;
      }
      break;
    case 'decorrelatedJitterV2': {
      const targetTicksFirst = baseDelayMs;
      const prev = prevValueState.value;
      const t = attemptZeroBased + random();
      const next = (2 ** t) * Math.tanh(Math.sqrt(P_FACTOR * t));
      const formulaIntrinsicValue = Math.max(0, next - prev);
      prevValueState.value = next;
      computed = formulaIntrinsicValue * RP_SCALING_FACTOR * targetTicksFirst;
      break;
    }
  }
  if (!Number.isFinite(computed) || computed < 0) {
    return 0;
  }
  return Math.min(maxDelayMs, computed);
}
