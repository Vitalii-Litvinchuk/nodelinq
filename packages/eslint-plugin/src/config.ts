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
  pipelineStageOrder:
    'Grid {{direction}} pipeline stage "{{name}}" (rank {{actual}}) breaks canonical ascending order (previous rank {{prev}}).',
  suggestReorderStages: 'Reorder pipeline stage array into canonical ascending rank order.',
  mandatoryStageMissing:
    'Mandatory grid DI stage or token "{{target}}" cannot be null, undefined, or replaced with a degenerate no-op.',
  brandForgeryForbidden:
    'Bypassing grid Typestate via "{{brand}}" assertion or @ts-expect-error weakens pipeline guarantees. Pass data through the corresponding DI stage instead.',
  renderMutationForbidden:
    'Mutation "{{expr}}" is forbidden inside display-only render callback. Emit a declarative data-grid-action or route through Write pipeline.',
  suggestImmutableSort: 'Replace .sort() with non-mutating .toSorted().',
  directStoreBypass:
    'Direct store mutator "{{method}}()" is forbidden inside UI/grid renderers; route edits through GridWritePipeline.enqueueWrite().',
  sealedOutputViolated:
    'ViewModelProjector / executeRead() must return a sealed FrozenGridSnapshot without DOM mutations or mutable array aliases.',
  unsafeClipboardHtml:
    'Unsafe HTML sink "{{sink}}" in clipboard parser. Use DOMParser (no script execution) or Element.setHTML() with a fallback.',
  unwrappedProxyInLinq:
    'Passing reactive Store/Proxy "{{arg}}" directly into $() / asEnumerable() may cause V8 megamorphic traps and leaked subscriptions.',
  suggestSnapshotWrap: 'Wrap reactive collection in snapshot({{arg}}) / toRaw({{arg}}) before entering LINQ.',
});

/** Pipeline brand names protected by `no-brand-forgery`. */
export const GRID_PIPELINE_BRANDS: ReadonlySet<string> = new Set([
  'SanitizedBatch',
  'ValidatedBatch',
  'StagedBatch',
  'FrozenGridSnapshot',
  'WriteReceipt',
  'SealedWriteResult',
  'RawMutationBatch',
]);

/** Canonical builder method ranks for Read and Write pipelines. */
export const BUILDER_WRITE_METHOD_RANKS: Readonly<Record<string, number>> = Object.freeze({
  withSanitizer: 20,
  withValidator: 30,
  withBatcher: 40,
  withCommitTransport: 50,
  withTelemetry: 60,
});

/** Render callback names guarded by `no-mutation-in-render-callback`. */
export const RENDER_CALLBACK_REGEX = /^render(Cell|Header|Row|Card|Preview)$/;
export const RENDER_CALLBACK_TYPES: ReadonlySet<string> = new Set([
  'CellRenderer',
  'HeaderRenderer',
  'RowRenderer',
  'CardRenderer',
  'PreviewRenderer',
]);

/** Array/Map/Set mutator method names blocked on non-local targets inside render callbacks. */
export const MUTATING_COLLECTION_METHODS: ReadonlySet<string> = new Set([
  'push',
  'pop',
  'shift',
  'unshift',
  'splice',
  'sort',
  'reverse',
  'fill',
  'copyWithin',
  'set',
  'add',
  'delete',
  'clear',
]);
