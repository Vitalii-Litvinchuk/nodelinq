/**
 * Lazy, zero-dependency worker_threads pool Adapter.
 * - Spawns workers lazily on the first parallel execution.
 * - Calls `worker.unref()` and terminates idle workers after `idleTimeoutMs` so
 *   the pool never keeps the Node.js process alive on exit.
 * - Supports AbortSignal cancellation via shared Int32Array + Atomics.
 */

import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { PARALLEL_CONFIG, PARALLEL_MESSAGES } from './config.ts';

let cachedCodeGenAllowed: 'yes' | 'no' | undefined;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
const workers: Worker[] = [];
const busy = new Set<Worker>();

const WORKER_SCRIPT = `
const { parentPort } = require('node:worker_threads');

function compileFn(src) {
  return new Function('return (' + src + ')')();
}

function buildKernel(stages) {
  return stages.map(s => ({ kind: s.kind, fn: compileFn(s.fnSource) }));
}

function checkCancel(cancelView) {
  if (!cancelView) return false;
  return Atomics.load(cancelView, 0) !== 0;
}

parentPort.on('message', (msg) => {
  try {
    const cancelView = msg.cancelSab ? new Int32Array(msg.cancelSab) : null;
    if (msg.type === 'sab-count') {
      const input = new globalThis[msg.ctorName](msg.inputSab);
      const kernel = buildKernel(msg.stages);
      const env = msg.env;
      let count = 0;
      for (let i = msg.start; i < msg.end; i++) {
        if ((i & 1023) === 0 && checkCancel(cancelView)) {
          parentPort.postMessage({ id: msg.id, cancelled: true });
          return;
        }
        let val = input[i];
        let keep = true;
        for (let k = 0; k < kernel.length; k++) {
          const st = kernel[k];
          if (st.kind === 'where') {
            if (!st.fn(val, env)) { keep = false; break; }
          } else {
            val = st.fn(val, env);
          }
        }
        if (keep) count++;
      }
      parentPort.postMessage({ id: msg.id, count });
      return;
    }

    if (msg.type === 'sab-write') {
      const input = new globalThis[msg.ctorName](msg.inputSab);
      const output = new globalThis[msg.ctorName](msg.outputSab);
      const kernel = buildKernel(msg.stages);
      const env = msg.env;
      let pos = msg.writeOffset;
      for (let i = msg.start; i < msg.end; i++) {
        if ((i & 1023) === 0 && checkCancel(cancelView)) {
          parentPort.postMessage({ id: msg.id, cancelled: true });
          return;
        }
        let val = input[i];
        let keep = true;
        for (let k = 0; k < kernel.length; k++) {
          const st = kernel[k];
          if (st.kind === 'where') {
            if (!st.fn(val, env)) { keep = false; break; }
          } else {
            val = st.fn(val, env);
          }
        }
        if (keep) output[pos++] = val;
      }
      parentPort.postMessage({ id: msg.id, written: pos - msg.writeOffset });
      return;
    }

    if (msg.type === 'chunk') {
      const kernel = buildKernel(msg.stages);
      const env = msg.env;
      const out = [];
      const items = msg.items;
      for (let i = 0; i < items.length; i++) {
        if ((i & 1023) === 0 && checkCancel(cancelView)) {
          parentPort.postMessage({ id: msg.id, cancelled: true });
          return;
        }
        let val = items[i];
        let keep = true;
        for (let k = 0; k < kernel.length; k++) {
          const st = kernel[k];
          if (st.kind === 'where') {
            if (!st.fn(val, env)) { keep = false; break; }
          } else {
            val = st.fn(val, env);
          }
        }
        if (keep) out.push(val);
      }
      parentPort.postMessage({ id: msg.id, items: out });
      return;
    }

    if (msg.type === 'aggregate') {
      const seedFn = compileFn(msg.seedSource);
      const updateFn = compileFn(msg.updateSource);
      const kernel = buildKernel(msg.stages);
      const env = msg.env;
      let acc = seedFn();
      const items = msg.items;
      for (let i = 0; i < items.length; i++) {
        if ((i & 1023) === 0 && checkCancel(cancelView)) {
          parentPort.postMessage({ id: msg.id, cancelled: true });
          return;
        }
        let val = items[i];
        let keep = true;
        for (let k = 0; k < kernel.length; k++) {
          const st = kernel[k];
          if (st.kind === 'where') {
            if (!st.fn(val, env)) { keep = false; break; }
          } else {
            val = st.fn(val, env);
          }
        }
        if (keep) acc = updateFn(acc, val, env);
      }
      parentPort.postMessage({ id: msg.id, acc });
    }
  } catch (err) {
    parentPort.postMessage({ id: msg.id, error: err instanceof Error ? err.message : String(err) });
  }
});
`;

/** Check once whether V8 allows dynamic code generation in this process. */
export function canGenerateCode(): boolean {
  if (cachedCodeGenAllowed !== undefined) {
    return cachedCodeGenAllowed === 'yes';
  }
  try {
    const probe = new Function('return 1') as () => number;
    cachedCodeGenAllowed = probe() === 1 ? 'yes' : 'no';
  } catch {
    cachedCodeGenAllowed = 'no';
  }
  return cachedCodeGenAllowed === 'yes';
}

/** Validate that a callback is likely serializable (not native or bound). */
export function validateSerializableFn(fn: Function): string {
  const source = Function.prototype.toString.call(fn);
  if (source.includes('[native code]') || fn.name.startsWith('bound ')) {
    throw new TypeError(PARALLEL_MESSAGES.nativeOrBoundFn);
  }
  return source;
}

/** Terminate all idle and active workers owned by the lazy pool. */
export async function disposeWorkerPool(): Promise<void> {
  if (idleTimer !== undefined) {
    clearTimeout(idleTimer);
    idleTimer = undefined;
  }
  const active = workers.splice(0, workers.length);
  busy.clear();
  await Promise.all(active.map((w) => w.terminate()));
}

/** Execute a batch of worker payloads using at most `degree` worker threads. */
export async function executeParallelTasks<TRes>(
  payloads: readonly Record<string, unknown>[],
  degree: number,
  signal?: AbortSignal,
): Promise<TRes[]> {
  if (payloads.length === 0) {
    return [];
  }
  signal?.throwIfAborted();

  if (idleTimer !== undefined) {
    clearTimeout(idleTimer);
    idleTimer = undefined;
  }

  const maxWorkers = Math.max(1, Math.min(degree || Math.max(1, availableParallelism() - 1), payloads.length));
  while (workers.length < maxWorkers) {
    const w = new Worker(WORKER_SCRIPT, { eval: true });
    w.unref();
    workers.push(w);
  }

  const cancelSab = signal ? new SharedArrayBuffer(4) : undefined;
  const cancelView = cancelSab ? new Int32Array(cancelSab) : undefined;
  const onAbort = (): void => {
    if (cancelView) {
      Atomics.store(cancelView, 0, 1);
    }
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  const results: TRes[] = new Array<TRes>(payloads.length);
  let nextIdx = 0;

  const runOnWorker = (worker: Worker): Promise<void> =>
    new Promise((resolve, reject) => {
      busy.add(worker);
      const dispatch = (): void => {
        if (nextIdx >= payloads.length) {
          busy.delete(worker);
          resolve();
          return;
        }
        const taskIdx = nextIdx++;
        const msg = Object.assign({}, payloads[taskIdx], { id: taskIdx, cancelSab });
        const onMsg = (reply: { id?: number; error?: string; cancelled?: boolean }): void => {
          worker.off('message', onMsg);
          worker.off('error', onErr);
          if (reply.error !== undefined) {
            busy.delete(worker);
            reject(new Error(PARALLEL_MESSAGES.workerExecutionError(reply.error)));
            return;
          }
          if (reply.cancelled || signal?.aborted) {
            busy.delete(worker);
            reject(signal?.reason ?? new Error('Parallel execution aborted.'));
            return;
          }
          results[taskIdx] = reply as unknown as TRes;
          dispatch();
        };
        const onErr = (err: Error): void => {
          worker.off('message', onMsg);
          worker.off('error', onErr);
          busy.delete(worker);
          reject(err);
        };
        worker.on('message', onMsg);
        worker.on('error', onErr);
        worker.postMessage(msg);
      };
      dispatch();
    });

  try {
    const active = workers.slice(0, maxWorkers);
    await Promise.all(active.map((w) => runOnWorker(w)));
    return results;
  } finally {
    signal?.removeEventListener('abort', onAbort);
    scheduleIdleCleanup();
  }
}

function scheduleIdleCleanup(): void {
  if (busy.size > 0 || workers.length === 0) {
    return;
  }
  idleTimer = setTimeout(() => {
    void disposeWorkerPool();
  }, PARALLEL_CONFIG.defaultIdleTimeoutMs);
  idleTimer.unref();
}
