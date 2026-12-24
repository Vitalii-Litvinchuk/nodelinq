/**
 * Public entry point for @nodelinq/async.
 * Leaves global prototypes untouched; import `@nodelinq/async/bridge` to enable .$
 * on AsyncIterator and Node.js Readable.
 */

import type { Readable } from 'node:stream';
import {
  BridgeConflictError,
  BridgeVersionError,
  defineSequenceMethod,
  deleteSequenceMethod,
} from '@nodelinq/core';
import { createAsyncSequence, createBatchedAsyncSequence } from './async-sequence.ts';
import { ASYNC_CONFIG, ASYNC_MESSAGES } from './config.ts';
import type {
  AsyncBridgeReport,
  AsyncIteratorShape,
  AsyncSeq,
  ReadableShape,
} from './contracts.ts';

export type * from './contracts.ts';
export { ASYNC_CONFIG } from './config.ts';

/** Lift an AsyncIterable, Node.js Readable, or sync collection into a batched AsyncSeq. */
export function async$<T = unknown>(source: Readable, batchSize?: number): AsyncSeq<T, ReadableShape>;
export function async$<T>(source: AsyncIterable<T>, batchSize?: number): AsyncSeq<T, AsyncIteratorShape>;
export function async$<T>(source: Iterable<T>, batchSize?: number): AsyncSeq<T, AsyncIteratorShape>;
export function async$<T>(source: unknown, batchSize?: number): AsyncSeq<T, AsyncIteratorShape> | AsyncSeq<T, ReadableShape> {
  return createAsyncSequence<T, AsyncIteratorShape>(source, batchSize);
}

/** Canonical alias for `async$()`. */
export const asAsyncEnumerable = async$;

/**
 * Lift a batch-yielding source (e.g. `postgres.js .cursor(1000)`) directly into
 * a batched AsyncSeq without flattening each batch into per-row async generator steps.
 */
export function asyncFromBatches<T>(
  source: AsyncIterable<readonly T[]> | Iterable<readonly T[]>,
  options?: {
    readonly batchSize?: number;
    readonly signal?: AbortSignal;
    readonly cleanup?: () => void | Promise<void>;
  },
): AsyncSeq<T, AsyncIteratorShape> {
  return createBatchedAsyncSequence<T>(source, options);
}

/** Static factory facade for async LINQ sequences. */
export const AsyncLinq = Object.freeze({
  from: async$,
  fromBatches: asyncFromBatches,
});

interface AsyncBridgeState {
  readonly version: string;
  readonly operatorName: string;
  readonly records: { readonly proto: object; readonly name: string }[];
  readonly asFn: Function;
  readonly getterFn: () => unknown;
}

function getNodeReadableCtor(): typeof Readable | undefined {
  const proc = typeof process !== 'undefined' ? (process as { getBuiltinModule?: (id: string) => unknown }) : undefined;
  const stream = proc?.getBuiltinModule?.('node:stream') as { Readable?: typeof Readable } | undefined;
  return stream?.Readable;
}

/** Install the opt-in async bridge on AsyncIterator.prototype and Readable.prototype. */
export function installAsyncBridge(options?: {
  readonly operatorName?: string;
  readonly onConflict?: 'warn' | 'throw';
}): AsyncBridgeReport {
  const marker = Symbol.for(ASYNC_CONFIG.globalSymbolKey);
  const registry = globalThis as unknown as Record<symbol, AsyncBridgeState | undefined>;
  const existing = registry[marker];
  const operatorName = options?.operatorName ?? ASYNC_CONFIG.operatorName;
  const policy =
    options?.onConflict ??
    (typeof process !== 'undefined' && process.env?.[ASYNC_CONFIG.envStrict] === ASYNC_CONFIG.strictEnabledValue
      ? 'throw'
      : 'warn');

  if (existing !== undefined) {
    if (existing.version !== ASYNC_CONFIG.version) {
      throw new BridgeVersionError(ASYNC_MESSAGES.bridgeVersionMismatch(existing.version, ASYNC_CONFIG.version));
    }
    return {
      version: existing.version,
      operatorName: existing.operatorName,
      installedOn: existing.records.map((r) => r.name),
      conflicts: [],
      alreadyInstalled: 'yes',
    };
  }

  const targets: { readonly name: string; readonly proto: object }[] = [];
  const ReadableCtor = getNodeReadableCtor();
  if (ReadableCtor !== undefined) {
    targets.push({ name: 'Readable.prototype', proto: ReadableCtor.prototype });
  }
  const asyncGenProto = Object.getPrototypeOf((async function* () {})());
  const asyncIterProto = asyncGenProto ? Object.getPrototypeOf(asyncGenProto) : null;
  if (asyncIterProto && asyncIterProto !== Object.prototype) {
    targets.push({ name: 'AsyncIterator.prototype', proto: asyncIterProto as object });
  }

  const asFn = function (this: unknown, batchSize?: number) {
    return createAsyncSequence(this, batchSize);
  };
  const getterFn = function (this: unknown) {
    return createAsyncSequence(this);
  };
  const setterFn = function (this: object, value: unknown): void {
    Object.defineProperty(this, operatorName, {
      value,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  };

  const records: { proto: object; name: string }[] = [];
  const installedOn: string[] = [];
  const conflicts: string[] = [];

  try {
    for (let i = 0; i < targets.length; i++) {
      const target = targets[i]!;
      for (const entry of [
        { name: ASYNC_CONFIG.asEnumerableName, desc: { value: asFn, writable: true, enumerable: false, configurable: true } },
        { name: operatorName, desc: { get: getterFn, set: setterFn, enumerable: false, configurable: true } },
      ]) {
        if (entry.name in target.proto) {
          const msg = ASYNC_MESSAGES.bridgeConflict(target.name, entry.name);
          conflicts.push(`${target.name}.${entry.name}`);
          if (policy === 'throw') {
            throw new BridgeConflictError(msg);
          }
          if (typeof process !== 'undefined' && typeof process.emitWarning === 'function') {
            process.emitWarning(msg, { code: ASYNC_CONFIG.warningCodeConflict });
          }
          continue;
        }
        Object.defineProperty(target.proto, entry.name, entry.desc);
        records.push({ proto: target.proto, name: entry.name });
        installedOn.push(`${target.name}.${entry.name}`);
      }
    }
  } catch (err) {
    for (let i = records.length - 1; i >= 0; i--) {
      const rec = records[i]!;
      Reflect.deleteProperty(rec.proto, rec.name);
    }
    throw err;
  }

  registry[marker] = { version: ASYNC_CONFIG.version, operatorName, records, asFn, getterFn };
  return {
    version: ASYNC_CONFIG.version,
    operatorName,
    installedOn,
    conflicts,
    alreadyInstalled: 'no',
  };
}

/** Remove all properties installed by the active async bridge. */
export function uninstallAsyncBridge(): void {
  const marker = Symbol.for(ASYNC_CONFIG.globalSymbolKey);
  const registry = globalThis as unknown as Record<symbol, AsyncBridgeState | undefined>;
  const state = registry[marker];
  if (state === undefined) {
    return;
  }
  for (let i = 0; i < state.records.length; i++) {
    const rec = state.records[i]!;
    const current = Object.getOwnPropertyDescriptor(rec.proto, rec.name);
    if (current && (current.value === state.asFn || current.get === state.getterFn)) {
      Reflect.deleteProperty(rec.proto, rec.name);
    }
  }
  Reflect.deleteProperty(registry, marker);
}

/** Register `.asAsync(batchSize?)` on @nodelinq/core sequences for direct chaining. */
export function registerAsyncExtension(): void {
  defineSequenceMethod('asAsync', function (this: unknown, batchSize?: number) {
    return createAsyncSequence(this, batchSize);
  });
}

/** Remove `.asAsync()` from @nodelinq/core sequences (intended for isolated tests). */
export function unregisterAsyncExtension(): void {
  deleteSequenceMethod('asAsync');
}
