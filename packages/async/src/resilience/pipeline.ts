/**
 * Pure functional resilience pipeline composer (zero God-class builder overhead).
 */

import type {
  ResilienceContext,
  ResilienceOperation,
  ResiliencePipeline,
  ResilienceStrategy,
} from './contracts.ts';

const EMPTY_CONTEXT: ResilienceContext = /* @__PURE__ */ Object.freeze({});

/** Compose zero or more ResilienceStrategies left-to-right (outermost first). */
/* @__NO_SIDE_EFFECTS__ */
export function createResiliencePipeline<T = unknown>(
  ...strategies: ReadonlyArray<ResilienceStrategy<T>>
): ResiliencePipeline<T> {
  return {
    execute<R extends T = T>(operation: ResilienceOperation<R>, context?: ResilienceContext): Promise<R> {
      const ctx = context ?? EMPTY_CONTEXT;
      let chain: ResilienceOperation<T> = operation as ResilienceOperation<T>;
      for (let i = strategies.length - 1; i >= 0; i--) {
        const strategy = strategies[i]!;
        const nextStep = chain;
        chain = (innerCtx: ResilienceContext) => strategy(nextStep, innerCtx);
      }
      return chain(ctx) as Promise<R>;
    },
  };
}
