/**
 * Shape-preserving materialization sinks for all supported collection shapes.
 * Enforces runtime Domain checks, creates PACKED V8 arrays, returns lazy
 * iterators for IteratorShape, applies NumericPolicy, and emits one-time
 * dev-only NODELINQ_LOSSY_INTEGER warnings with zero production overhead.
 * @decision DR-003
 */

import {
  BIGINT_TYPED_NAMES,
  BRIDGE_CONFIG,
  INTEGER_BOUNDS,
  INTEGER_TYPED_NAMES,
  MESSAGES,
  NARROW_FLOAT_TYPED_NAMES,
  NumericPolicy,
  ShapeKind,
} from '../config/linq.config.ts';
import type {
  LowerRequest,
  NumericPolicy as NumericPolicyType,
} from '../contracts/linq.types.ts';
import { NumericLossError, ShapeViolationError } from './errors.ts';

const warnedSites = new Set<string>();

/**
 * Materialize a lazy sequence into the target shape descriptor.
 * Preserves the native collection type and never mutates the source.
 */
export function lowerToShape(request: LowerRequest): unknown {
  const { shape } = request;
  switch (shape.kind) {
    case ShapeKind.Array:
    case ShapeKind.ReadonlyArray:
      return lowerToArray(request);
    case ShapeKind.String:
      return lowerToString(request);
    case ShapeKind.Set:
    case ShapeKind.ReadonlySet:
      return lowerToSet(request);
    case ShapeKind.Map:
    case ShapeKind.ReadonlyMap:
      return lowerToMap(request);
    case ShapeKind.Buffer:
      return lowerToBuffer(request);
    case ShapeKind.Typed:
      return lowerToTypedArray(request);
    case ShapeKind.Iterator:
      return createLazyIteratorObject(request);
    default:
      return lowerToArray(request);
  }
}

function lowerToArray(request: LowerRequest): unknown[] {
  // Always start with [] and push so V8 maintains PACKED elements instead of HOLEY.
  const out: unknown[] = [];
  request.forEachWhile((item: unknown) => {
    out.push(request.unwrapNested(item));
    return true;
  });
  return out;
}

function lowerToString(request: LowerRequest): string {
  let out = '';
  request.forEachWhile((item: unknown) => {
    if (typeof item !== 'string') {
      throw new ShapeViolationError(MESSAGES.shapeStringViolation(describeValue(item)));
    }
    out += item;
    return true;
  });
  return out;
}

function lowerToSet(request: LowerRequest): Set<unknown> {
  const out = new Set<unknown>();
  request.forEachWhile((item: unknown) => {
    out.add(request.unwrapNested(item));
    return true;
  });
  return out;
}

function lowerToMap(request: LowerRequest): Map<unknown, unknown> {
  const out = new Map<unknown, unknown>();
  request.forEachWhile((item: unknown) => {
    if (!Array.isArray(item) || item.length !== 2) {
      throw new ShapeViolationError(MESSAGES.shapeMapViolation(describeValue(item)));
    }
    out.set(item[0], request.unwrapNested(item[1]));
    return true;
  });
  return out;
}

function lowerToBuffer(request: LowerRequest): Buffer {
  if (typeof Buffer === 'undefined') {
    throw new TypeError('Node.js Buffer is not available in this runtime. Use Uint8Array instead.');
  }
  const numbers = collectCheckedNumbers(request, 'Buffer');
  const buf = request.options?.shared === 'shared'
    ? Buffer.from(new SharedArrayBuffer(numbers.length))
    : Buffer.allocUnsafe(numbers.length);
  for (let i = 0; i < numbers.length; i++) {
    buf[i] = numbers[i] as number;
  }
  return buf;
}

function lowerToTypedArray(request: LowerRequest): ArrayBufferView {
  const ctorName = request.shape.ctorName;
  const Ctor = request.shape.ctor as new (buffer: ArrayBufferLike | number) => ArrayBufferView & {
    [index: number]: number | bigint;
    readonly length: number;
    readonly BYTES_PER_ELEMENT: number;
  };
  if (BIGINT_TYPED_NAMES.has(ctorName)) {
    const values = collectCheckedBigInts(request, ctorName);
    return instantiateTyped(Ctor, values, request.options?.shared === 'shared');
  }
  const values = collectCheckedNumbers(request, ctorName);
  return instantiateTyped(Ctor, values, request.options?.shared === 'shared');
}

function instantiateTyped<TVal extends number | bigint>(
  Ctor: new (buffer: ArrayBufferLike | number) => ArrayBufferView & {
    [index: number]: TVal;
    readonly length: number;
    readonly BYTES_PER_ELEMENT: number;
  },
  values: readonly TVal[],
  useShared: boolean,
): ArrayBufferView {
  const probe = new Ctor(0);
  const byteLength = values.length * probe.BYTES_PER_ELEMENT;
  const view = useShared
    ? new Ctor(new SharedArrayBuffer(byteLength))
    : new Ctor(values.length);
  for (let i = 0; i < values.length; i++) {
    view[i] = values[i] as TVal;
  }
  return view;
}

function collectCheckedBigInts(request: LowerRequest, ctorName: string): bigint[] {
  const out: bigint[] = [];
  request.forEachWhile((item: unknown) => {
    if (typeof item !== 'bigint') {
      throw new ShapeViolationError(MESSAGES.shapeBigIntViolation(ctorName, describeValue(item)));
    }
    out.push(item);
    return true;
  });
  return out;
}

function collectCheckedNumbers(request: LowerRequest, ctorName: string): number[] {
  const isInteger = ctorName === 'Buffer' || INTEGER_TYPED_NAMES.has(ctorName);
  const isNarrowFloat = !isInteger && NARROW_FLOAT_TYPED_NAMES.has(ctorName);
  const bounds = isInteger ? INTEGER_BOUNDS[ctorName] : undefined;
  const checkDev = isInteger && request.policy === NumericPolicy.Native && isDevWarningEnabled();
  const strictFloat = request.options?.strictFloat;
  const checkFloat =
    isNarrowFloat &&
    strictFloat !== 'ignore' &&
    (strictFloat === 'warn' || isExplicitDebugEnabled());
  const entrySite =
    checkDev || checkFloat || request.policy === NumericPolicy.Throw ? captureCallSite() : 'unknown location';
  const out: number[] = [];

  request.forEachWhile((item: unknown) => {
    if (typeof item !== 'number') {
      throw new ShapeViolationError(MESSAGES.shapeTypedViolation(ctorName, describeValue(item)));
    }
    if (bounds !== undefined) {
      if (checkDev) {
        maybeEmitLossyWarning(ctorName, item, bounds, entrySite);
      }
      out.push(applyNumericPolicy(item, request.policy, ctorName, bounds, entrySite));
    } else {
      if (checkFloat) {
        maybeEmitLossyFloatWarning(ctorName, item, entrySite);
      }
      // Always preserve native JS/IEEE-754 slot semantics — never transform float data silently.
      out.push(item);
    }
    return true;
  });
  return out;
}

function applyNumericPolicy(
  value: number,
  policy: NumericPolicyType,
  ctorName: string,
  bounds: { readonly min: number; readonly max: number },
  entrySite: string,
): number {
  switch (policy) {
    case NumericPolicy.Native:
    case NumericPolicy.Truncate:
      return value;
    case NumericPolicy.Round:
      return Math.round(value);
    case NumericPolicy.Floor:
      return Math.floor(value);
    case NumericPolicy.Ceil:
      return Math.ceil(value);
    case NumericPolicy.Clamp: {
      if (!Number.isFinite(value)) {
        return Number.isNaN(value) ? 0 : value > 0 ? bounds.max : bounds.min;
      }
      const rounded = Math.round(value);
      return rounded < bounds.min ? bounds.min : rounded > bounds.max ? bounds.max : rounded;
    }
    case NumericPolicy.Throw: {
      const reason = detectLossReason(value, bounds);
      if (reason !== undefined) {
        throw new NumericLossError(
          MESSAGES.lossyInteger(ctorName, value, reason, entrySite),
          value,
          ctorName,
        );
      }
      return value;
    }
    default:
      return value;
  }
}

function isExplicitDebugEnabled(): boolean {
  if (typeof process === 'undefined' || !process.env) {
    return false;
  }
  return process.env[BRIDGE_CONFIG.envDebug] === BRIDGE_CONFIG.strictEnabledValue;
}

function isDevWarningEnabled(): boolean {
  if (typeof process === 'undefined' || !process.env) {
    return false;
  }
  if (process.env[BRIDGE_CONFIG.envDebug] === BRIDGE_CONFIG.strictEnabledValue) {
    return true;
  }
  return process.env[BRIDGE_CONFIG.envNodeEnv] !== BRIDGE_CONFIG.productionEnvValue;
}

function detectFloatLossReason(ctorName: string, value: number): string | undefined {
  if (!Number.isFinite(value) || value === 0) {
    return undefined;
  }
  let narrowed: number;
  if (ctorName === 'Float32Array') {
    narrowed = Math.fround(value);
  } else if (ctorName === 'Float16Array' && typeof Math.f16round === 'function') {
    narrowed = Math.f16round(value);
  } else {
    return undefined;
  }
  if (!Number.isFinite(narrowed)) {
    return MESSAGES.lossyFloatReasonOverflow;
  }
  if (narrowed === 0) {
    return MESSAGES.lossyFloatReasonUnderflow;
  }
  return undefined;
}

function maybeEmitLossyFloatWarning(ctorName: string, value: number, site: string): void {
  if (typeof process === 'undefined' || typeof process.emitWarning !== 'function') {
    return;
  }
  const reason = detectFloatLossReason(ctorName, value);
  if (reason === undefined) {
    return;
  }
  const key = `float:${ctorName}:${site}`;
  if (warnedSites.has(key)) {
    return;
  }
  warnedSites.add(key);
  process.emitWarning(MESSAGES.lossyFloat(ctorName, value, reason, site), {
    code: BRIDGE_CONFIG.warningCodeLossyFloat,
  });
}

function detectLossReason(
  value: number,
  bounds: { readonly min: number; readonly max: number },
): string | undefined {
  if (!Number.isFinite(value)) {
    return MESSAGES.lossyReasonNonFinite;
  }
  if (!Number.isInteger(value)) {
    return MESSAGES.lossyReasonFractional;
  }
  if (value < bounds.min || value > bounds.max) {
    return MESSAGES.lossyReasonOverflow;
  }
  return undefined;
}

function maybeEmitLossyWarning(
  ctorName: string,
  value: number,
  bounds: { readonly min: number; readonly max: number },
  site: string,
): void {
  const reason = detectLossReason(value, bounds);
  if (reason === undefined) {
    return;
  }
  const key = `${ctorName}:${site}`;
  if (warnedSites.has(key)) {
    return;
  }
  warnedSites.add(key);
  process.emitWarning(MESSAGES.lossyInteger(ctorName, value, reason, site), {
    code: BRIDGE_CONFIG.warningCodeLossyInteger,
  });
}

function captureCallSite(): string {
  const stack = new Error().stack;
  if (stack === undefined) {
    return 'unknown location';
  }
  const lines = stack.split('\n');
  for (let i = 1; i < lines.length; i++) {
    const line = (lines[i] as string).trim();
    if (
      !line.includes('sequence-sinks.') &&
      !line.includes('sequence.') &&
      !line.includes('pipeline-runner.') &&
      !line.includes('source-dispatcher.')
    ) {
      return line.replace(/^at\s+/, '');
    }
  }
  return 'unknown location';
}

function createLazyIteratorObject(request: LowerRequest): IteratorObject<unknown, undefined, unknown> {
  const gen = (function* () {
    const it = request.iterate();
    let step = it.next();
    while (!step.done) {
      yield request.unwrapNested(step.value);
      step = it.next();
    }
  })();
  return gen as unknown as IteratorObject<unknown, undefined, unknown>;
}

function describeValue(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return `Array(${String(value.length)})`;
  }
  return typeof value;
}
