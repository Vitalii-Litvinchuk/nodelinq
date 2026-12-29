/**
 * Pure disposal symbols compatible with Node 22+, Safari < 27.3, and ES2026 native `using`.
 */

const symRef = Symbol as unknown as {
  readonly dispose?: symbol;
  readonly asyncDispose?: symbol;
  for(key: string): symbol;
};

export const DISPOSE_SYMBOL: symbol = /* @__PURE__ */ (() =>
  symRef.dispose ?? symRef.for('Symbol.dispose'))();

export const ASYNC_DISPOSE_SYMBOL: symbol = /* @__PURE__ */ (() =>
  symRef.asyncDispose ?? symRef.for('Symbol.asyncDispose'))();
