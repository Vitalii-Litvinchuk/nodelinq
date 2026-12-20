/**
 * Shared rule constants, integer bounds, and English diagnostics
 * for @nodelinq/eslint-plugin (compatible with ESLint v9+ and Oxlint JS Plugins).
 */

/** Built-in integer TypedArray and Buffer constructor names eligible for lossy warnings. */
export const INTEGER_CTORS: ReadonlySet<string> = new Set([
  'Int8Array',
  'Uint8Array',
  'Uint8ClampedArray',
  'Int16Array',
  'Uint16Array',
  'Int32Array',
  'Uint32Array',
  'Buffer',
]);

/** Built-in reduced-precision float TypedArray names (opt-in via strictFloat). */
export const FLOAT_CTORS: ReadonlySet<string> = new Set([
  'Float32Array',
  'Float16Array',
]);

/** Inclusive numeric ranges for literal overflow detection. */
export const INTEGER_BOUNDS: Readonly<Record<string, { readonly min: number; readonly max: number }>> = Object.freeze({
  Int8Array: Object.freeze({ min: -128, max: 127 }),
  Uint8Array: Object.freeze({ min: 0, max: 255 }),
  Uint8ClampedArray: Object.freeze({ min: 0, max: 255 }),
  Buffer: Object.freeze({ min: 0, max: 255 }),
  Int16Array: Object.freeze({ min: -32768, max: 32767 }),
  Uint16Array: Object.freeze({ min: 0, max: 65535 }),
  Int32Array: Object.freeze({ min: -2147483648, max: 2147483647 }),
  Uint32Array: Object.freeze({ min: 0, max: 4294967295 }),
});

/** Math methods whose return values may be fractional. */
export const RISKY_MATH_METHODS: ReadonlySet<string> = new Set([
  'sqrt',
  'cbrt',
  'pow',
  'exp',
  'expm1',
  'log',
  'log1p',
  'log2',
  'log10',
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'atan2',
  'sinh',
  'cosh',
  'tanh',
  'hypot',
  'random',
  'fround',
  'f16round',
]);

/** Math methods that always produce integer (or non-finite) values. */
export const SAFE_MATH_METHODS: ReadonlySet<string> = new Set([
  'trunc',
  'floor',
  'round',
  'ceil',
  'imul',
  'clz32',
]);

/** Explicit policies offered as ESLint suggestions (never silent autofix). */
export const SUGGESTION_POLICIES = ['truncate', 'round', 'clamp', 'throw'] as const;

/** English diagnostic and suggestion message templates. */
export const RULE_MESSAGES = Object.freeze({
  lossyConversion:
    'Potential lossy conversion into {{target}}: fractional values are truncated and out-of-range numbers wrap modulo target range. Add .numeric(...) or round explicitly.',
  suggestPolicy: 'Append .numeric(\'{{policy}}\') to make conversion semantics explicit.',
  lossyFloat:
    'Narrowing JS numbers to {{target}} may overflow to Infinity or underflow to 0 without changing data automatically. Pass { strictFloat: \'warn\' } to observe or { strictFloat: \'ignore\' } to acknowledge.',
  suggestFloatOption: 'Pass { strictFloat: \'{{mode}}\' } to make float diagnostics explicit.',
});
