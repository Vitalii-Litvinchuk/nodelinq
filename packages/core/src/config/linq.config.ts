/**
 * Canonical configuration, closed-set enum objects (erasableSyntaxOnly-safe),
 * numeric bounds, and English message catalog for @nodelinq/core.
 * @decision DR-002
 */

/** Closed set of collection shapes preserved across a LINQ pipeline. */
export const ShapeKind = {
  Array: 'array',
  ReadonlyArray: 'array-ro',
  String: 'string',
  Set: 'set',
  ReadonlySet: 'set-ro',
  Map: 'map',
  ReadonlyMap: 'map-ro',
  Typed: 'typed',
  Buffer: 'buffer',
  Iterator: 'iterator',
} as const;

/** Iteration granularity when lifting a string into a sequence. */
export const TextUnit = {
  CodePoint: 'code-point',
  CodeUnit: 'code-unit',
  Grapheme: 'grapheme',
} as const;

/** Explicit rounding, clamping, or validation policy for integer shapes. */
export const NumericPolicy = {
  Native: 'native',
  Truncate: 'truncate',
  Round: 'round',
  Floor: 'floor',
  Ceil: 'ceil',
  Clamp: 'clamp',
  Throw: 'throw',
} as const;

/** Discriminant values for flat pipeline stage descriptors. */
export const StageKind = {
  Where: 'where',
  Select: 'select',
  SelectMany: 'selectMany',
  Let: 'let',
  Skip: 'skip',
  Take: 'take',
  SkipWhile: 'skipWhile',
  TakeWhile: 'takeWhile',
  Distinct: 'distinct',
  DistinctBy: 'distinctBy',
  Reverse: 'reverse',
  Shuffle: 'shuffle',
  Concat: 'concat',
  Numeric: 'numeric',
  Index: 'index',
  Zip: 'zip',
  Join: 'join',
  LeftJoin: 'leftJoin',
  RightJoin: 'rightJoin',
  GroupBy: 'groupBy',
  Chunk: 'chunk',
  Order: 'order',
} as const;

/** Conflict handling policy when installing prototype bridge properties. */
export const ConflictPolicy = {
  Warn: 'warn',
  Throw: 'throw',
} as const;

/** Discriminant for structured validation results. */
export const ResultKind = {
  Ok: 'ok',
  Err: 'err',
} as const;

/** Runtime constants governing opt-in prototype bridge installation. */
export const BRIDGE_CONFIG = {
  version: '0.4.0',
  globalSymbolKey: 'nodelinq.bridge',
  asEnumerableName: 'asEnumerable',
  operatorName: '$',
  fallbackOperatorName: 'linq',
  warningCodeLossyInteger: 'NODELINQ_LOSSY_INTEGER',
  warningCodeLossyFloat: 'NODELINQ_LOSSY_FLOAT',
  warningCodeBridgeConflict: 'NODELINQ_BRIDGE_CONFLICT',
  envStrict: 'NODELINQ_STRICT',
  envDebug: 'NODELINQ_DEBUG',
  envNodeEnv: 'NODE_ENV',
  productionEnvValue: 'production',
  strictEnabledValue: '1',
  inspectSampleLimit: 10,
} as const;

/** Inclusive numeric ranges for built-in integer TypedArray views and Buffer. */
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

/** Constructor names representing integer TypedArray views (warning-eligible). */
export const INTEGER_TYPED_NAMES: ReadonlySet<string> = new Set([
  'Int8Array',
  'Uint8Array',
  'Uint8ClampedArray',
  'Int16Array',
  'Uint16Array',
  'Int32Array',
  'Uint32Array',
]);

/** Constructor names representing BigInt TypedArray views. */
export const BIGINT_TYPED_NAMES: ReadonlySet<string> = new Set([
  'BigInt64Array',
  'BigUint64Array',
]);

/** Narrower floating-point TypedArray views susceptible to overflow/underflow from JS number. */
export const NARROW_FLOAT_TYPED_NAMES: ReadonlySet<string> = new Set([
  'Float16Array',
  'Float32Array',
]);

/** Frozen singleton descriptors for non-parameterized built-in shapes. */
export const DEFAULT_SHAPES = Object.freeze({
  array: Object.freeze({
    kind: ShapeKind.Array,
    ctor: Array,
    unit: TextUnit.CodePoint,
    readonlyMode: 'mutable' as const,
    ctorName: 'Array',
  }),
  arrayReadonly: Object.freeze({
    kind: ShapeKind.ReadonlyArray,
    ctor: Array,
    unit: TextUnit.CodePoint,
    readonlyMode: 'readonly' as const,
    ctorName: 'Array',
  }),
  stringCodePoint: Object.freeze({
    kind: ShapeKind.String,
    ctor: String,
    unit: TextUnit.CodePoint,
    readonlyMode: 'readonly' as const,
    ctorName: 'String',
  }),
  stringCodeUnit: Object.freeze({
    kind: ShapeKind.String,
    ctor: String,
    unit: TextUnit.CodeUnit,
    readonlyMode: 'readonly' as const,
    ctorName: 'String',
  }),
  stringGrapheme: Object.freeze({
    kind: ShapeKind.String,
    ctor: String,
    unit: TextUnit.Grapheme,
    readonlyMode: 'readonly' as const,
    ctorName: 'String',
  }),
  set: Object.freeze({
    kind: ShapeKind.Set,
    ctor: Set,
    unit: TextUnit.CodePoint,
    readonlyMode: 'mutable' as const,
    ctorName: 'Set',
  }),
  setReadonly: Object.freeze({
    kind: ShapeKind.ReadonlySet,
    ctor: Set,
    unit: TextUnit.CodePoint,
    readonlyMode: 'readonly' as const,
    ctorName: 'Set',
  }),
  map: Object.freeze({
    kind: ShapeKind.Map,
    ctor: Map,
    unit: TextUnit.CodePoint,
    readonlyMode: 'mutable' as const,
    ctorName: 'Map',
  }),
  mapReadonly: Object.freeze({
    kind: ShapeKind.ReadonlyMap,
    ctor: Map,
    unit: TextUnit.CodePoint,
    readonlyMode: 'readonly' as const,
    ctorName: 'Map',
  }),
  buffer: Object.freeze({
    kind: ShapeKind.Buffer,
    ctor: typeof Buffer !== 'undefined' ? Buffer : Uint8Array,
    unit: TextUnit.CodePoint,
    readonlyMode: 'mutable' as const,
    ctorName: 'Buffer',
  }),
  iterator: Object.freeze({
    kind: ShapeKind.Iterator,
    ctor: typeof Iterator !== 'undefined' ? Iterator : Object,
    unit: TextUnit.CodePoint,
    readonlyMode: 'mutable' as const,
    ctorName: 'Iterator',
  }),
});

/** Public English error and warning message templates. */
export const MESSAGES = Object.freeze({
  sequenceConsumed:
    'Cannot iterate a single-use Iterator sequence more than once. Materialize it with .to(Array) if you need repeated passes.',
  emptySequence: 'Sequence contains no elements.',
  indexOutOfRange: 'Index is out of range for this sequence.',
  invalidChunkSize: 'Chunk size must be a positive integer greater than zero.',
  unsupportedSource: 'Value is not a supported Iterable or ArrayLike source.',
  nullOrUndefinedSource: 'Source collection cannot be null or undefined.',
  nullOrUndefinedCallback: 'Callback argument cannot be null or undefined.',
  shapeStringViolation: (received: string): string =>
    `String shape requires every element to be a string, but received ${received}. Use .as(Array) before projecting to non-string values.`,
  shapeMapViolation: (received: string): string =>
    `Map shape requires every element to be a [key, value] tuple of length 2, but received ${received}. Use .as(Array) before projecting to non-entry values.`,
  shapeTypedViolation: (ctorName: string, received: string): string =>
    `${ctorName} shape requires every element to be a number, but received ${received}. Use .as(Array) before projecting to non-numeric values.`,
  shapeBigIntViolation: (ctorName: string, received: string): string =>
    `${ctorName} shape requires every element to be a bigint, but received ${received}. Use .as(Array) before projecting to non-bigint values.`,
  lossyInteger: (ctorName: string, value: number, reason: string, site: string): string =>
    `Lossy conversion to ${ctorName}: value ${String(value)} ${reason} at ${site}. Add .numeric('truncate' | 'round' | 'floor' | 'ceil' | 'clamp' | 'throw') to state your intent explicitly.`,
  lossyReasonNonFinite: 'is not finite and will become 0',
  lossyReasonFractional: 'will be truncated to an integer',
  lossyReasonOverflow: 'overflows target range and will wrap modulo range',
  lossyFloat: (ctorName: string, value: number, reason: string, site: string): string =>
    `Lossy float conversion to ${ctorName}: value ${String(value)} ${reason} at ${site}. Pass { strictFloat: 'ignore' } to silence this warning.`,
  lossyFloatReasonOverflow: 'overflows target finite range and becomes non-finite',
  lossyFloatReasonUnderflow: 'underflows subnormal range and becomes 0',
  bridgeVersionMismatch: (existing: string, incoming: string): string =>
    `Cannot install @nodelinq/core bridge v${incoming}: version v${existing} is already installed on globalThis.`,
  bridgeConflict: (protoName: string, propName: string): string =>
    `Skipped installing "${propName}" on ${protoName}: a non-nodelinq property with that name already exists.`,
  invalidTargetToken: 'Unsupported target shape token passed to .as() or .to().',
  negativeNumericCount: 'Count must be a non-negative safe integer.',
  rangeStartInvalid: 'Range start must be a safe integer.',
  rangeCountInvalid: 'Range count must be a non-negative safe integer.',
  rangeOverflow: 'Range exceeds JavaScript safe integer limits (start + count - 1 must be a safe integer).',
  repeatCountInvalid: 'Repeat count must be a non-negative safe integer.',
});
