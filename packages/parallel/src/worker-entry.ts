/**
 * Static ESM worker entry point for @nodelinq/parallel (eliminates `{ eval: true }`).
 * Supports both cached CSP-safe ESM module exports and `new Function()` string stages.
 */

import { parentPort } from 'node:worker_threads';

export interface WorkerStagePayload {
  readonly kind: 'where' | 'select';
  readonly fnSource?: string;
  readonly moduleUrl?: string;
  readonly exportName?: string;
}

export interface WorkerMessage {
  readonly id: number;
  readonly type: 'sab-count' | 'sab-write' | 'chunk' | 'aggregate';
  readonly ctorName?: string;
  readonly inputSab?: SharedArrayBuffer;
  readonly outputSab?: SharedArrayBuffer;
  readonly inputByteOffset?: number;
  readonly inputLength?: number;
  readonly start?: number;
  readonly end?: number;
  readonly writeOffset?: number;
  readonly numericPolicy?: string;
  readonly items?: readonly unknown[];
  readonly stages: readonly WorkerStagePayload[];
  readonly env: Record<string, unknown>;
  readonly seedSource?: string;
  readonly seedModuleUrl?: string;
  readonly seedExportName?: string;
  readonly updateSource?: string;
  readonly updateModuleUrl?: string;
  readonly updateExportName?: string;
  readonly cancelSab?: SharedArrayBuffer;
}

export const INTEGER_LIMITS: Readonly<Record<string, { readonly min: number; readonly max: number }>> = Object.freeze({
  Int8Array: { min: -128, max: 127 },
  Uint8Array: { min: 0, max: 255 },
  Uint8ClampedArray: { min: 0, max: 255 },
  Int16Array: { min: -32768, max: 32767 },
  Uint16Array: { min: 0, max: 65535 },
  Int32Array: { min: -2147483648, max: 2147483647 },
  Uint32Array: { min: 0, max: 4294967295 },
});

const fnCache = new Map<string, (...args: unknown[]) => unknown>();
const modCache = new Map<string, Promise<Record<string, unknown>>>();

export function compileFn(src: string): (...args: unknown[]) => unknown {
  let cached = fnCache.get(src);
  if (cached === undefined) {
    cached = new Function(`return (${src})`)() as (...args: unknown[]) => unknown;
    fnCache.set(src, cached);
  }
  return cached;
}

export async function resolveStageFn(
  spec: { readonly fnSource?: string; readonly moduleUrl?: string; readonly exportName?: string },
): Promise<(...args: unknown[]) => unknown> {
  if (spec.moduleUrl !== undefined && spec.exportName !== undefined) {
    let pending = modCache.get(spec.moduleUrl);
    if (pending === undefined) {
      pending = import(spec.moduleUrl) as Promise<Record<string, unknown>>;
      modCache.set(spec.moduleUrl, pending);
    }
    const mod = await pending;
    const candidate = mod[spec.exportName];
    if (typeof candidate !== 'function') {
      throw new TypeError(`Worker module "${spec.moduleUrl}" does not export callable "${spec.exportName}".`);
    }
    return candidate as (...args: unknown[]) => unknown;
  }
  if (spec.fnSource !== undefined) {
    return compileFn(spec.fnSource);
  }
  throw new TypeError('Invalid worker stage payload: missing both moduleUrl and fnSource.');
}

export async function buildKernel(
  stages: readonly WorkerStagePayload[],
): Promise<readonly { readonly kind: 'where' | 'select'; readonly fn: (...args: unknown[]) => unknown }[]> {
  const kernel: { kind: 'where' | 'select'; fn: (...args: unknown[]) => unknown }[] = [];
  for (let i = 0; i < stages.length; i++) {
    const s = stages[i]!;
    kernel.push({ kind: s.kind, fn: await resolveStageFn(s) });
  }
  return kernel;
}

export function checkCancel(cancelView: Int32Array | null): boolean {
  if (cancelView === null) return false;
  return Atomics.load(cancelView, 0) !== 0;
}

export function applyTypedNumericPolicy(
  value: unknown,
  ctorName: string,
  policy: string,
): number {
  if (typeof value !== 'number') {
    throw new TypeError(`Expected number for ${ctorName}, received ${typeof value}.`);
  }
  const bounds = INTEGER_LIMITS[ctorName];
  if (bounds === undefined) {
    return value;
  }
  switch (policy) {
    case 'round':
      return Math.round(value);
    case 'floor':
      return Math.floor(value);
    case 'ceil':
      return Math.ceil(value);
    case 'clamp': {
      if (!Number.isFinite(value)) {
        return Number.isNaN(value) ? 0 : value > 0 ? bounds.max : bounds.min;
      }
      const rounded = Math.round(value);
      return rounded < bounds.min ? bounds.min : rounded > bounds.max ? bounds.max : rounded;
    }
    case 'throw': {
      if (!Number.isFinite(value) || !Number.isInteger(value) || value < bounds.min || value > bounds.max) {
        throw new RangeError(`Lossy conversion to ${ctorName}: value ${String(value)}.`);
      }
      return value;
    }
    default:
      return value;
  }
}

export function runPipeline(
  initial: unknown,
  kernel: readonly { readonly kind: 'where' | 'select'; readonly fn: (...args: unknown[]) => unknown }[],
  env: Record<string, unknown>,
): { keep: true; value: unknown } | { keep: false } {
  let val = initial;
  for (let k = 0; k < kernel.length; k++) {
    const st = kernel[k]!;
    if (st.kind === 'where') {
      if (!st.fn(val, env)) return { keep: false };
    } else {
      val = st.fn(val, env);
    }
  }
  return { keep: true, value: val };
}

type TypedViewCtor = new (buffer: SharedArrayBuffer, byteOffset?: number, length?: number) => ArrayBufferView & {
  [index: number]: number;
};

export async function handleMessage(msg: WorkerMessage): Promise<void> {
  if (parentPort === null) return;
  try {
    const cancelView = msg.cancelSab !== undefined ? new Int32Array(msg.cancelSab) : null;
    const kernel = await buildKernel(msg.stages);
    const env = msg.env;
    const globals = globalThis as unknown as Record<string, TypedViewCtor>;

    if (msg.type === 'sab-count') {
      const Ctor = globals[msg.ctorName!]!;
      const input = new Ctor(msg.inputSab!, msg.inputByteOffset ?? 0, msg.inputLength);
      const start = msg.start ?? 0;
      const end = msg.end ?? 0;
      let count = 0;
      for (let i = start; i < end; i++) {
        if ((i & 1023) === 0 && checkCancel(cancelView)) {
          parentPort.postMessage({ id: msg.id, cancelled: true });
          return;
        }
        if (runPipeline(input[i], kernel, env).keep) count++;
      }
      parentPort.postMessage({ id: msg.id, count });
      return;
    }

    if (msg.type === 'sab-write') {
      const Ctor = globals[msg.ctorName!]!;
      const input = new Ctor(msg.inputSab!, msg.inputByteOffset ?? 0, msg.inputLength);
      const output = new Ctor(msg.outputSab!);
      const start = msg.start ?? 0;
      const end = msg.end ?? 0;
      const writeOffset = msg.writeOffset ?? 0;
      const policy = msg.numericPolicy ?? 'native';
      let pos = writeOffset;
      for (let i = start; i < end; i++) {
        if ((i & 1023) === 0 && checkCancel(cancelView)) {
          parentPort.postMessage({ id: msg.id, cancelled: true });
          return;
        }
        const res = runPipeline(input[i], kernel, env);
        if (res.keep) {
          output[pos++] = applyTypedNumericPolicy(res.value, msg.ctorName!, policy);
        }
      }
      parentPort.postMessage({ id: msg.id, written: pos - writeOffset });
      return;
    }

    if (msg.type === 'chunk') {
      const items = msg.items ?? [];
      const out: unknown[] = [];
      for (let i = 0; i < items.length; i++) {
        if ((i & 1023) === 0 && checkCancel(cancelView)) {
          parentPort.postMessage({ id: msg.id, cancelled: true });
          return;
        }
        const res = runPipeline(items[i], kernel, env);
        if (res.keep) out.push(res.value);
      }
      parentPort.postMessage({ id: msg.id, items: out });
      return;
    }

    if (msg.type === 'aggregate') {
      const seedFn = await resolveStageFn({
        fnSource: msg.seedSource,
        moduleUrl: msg.seedModuleUrl,
        exportName: msg.seedExportName,
      });
      const updateFn = await resolveStageFn({
        fnSource: msg.updateSource,
        moduleUrl: msg.updateModuleUrl,
        exportName: msg.updateExportName,
      });
      let acc = seedFn();
      const items = msg.items ?? [];
      for (let i = 0; i < items.length; i++) {
        if ((i & 1023) === 0 && checkCancel(cancelView)) {
          parentPort.postMessage({ id: msg.id, cancelled: true });
          return;
        }
        const res = runPipeline(items[i], kernel, env);
        if (res.keep) acc = updateFn(acc, res.value, env);
      }
      parentPort.postMessage({ id: msg.id, acc });
    }
  } catch (err) {
    parentPort.postMessage({ id: msg.id, error: err instanceof Error ? err.message : String(err) });
  }
}

if (parentPort !== null) {
  parentPort.on('message', (msg: WorkerMessage) => {
    void handleMessage(msg);
  });
}
