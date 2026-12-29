/**
 * Static ESM worker entry point executed inside Node.js worker_threads.
 * Imports user handler strictly via moduleUrl + exportName (0 eval, 0 new Function).
 */

import { isMainThread, parentPort } from 'node:worker_threads';

export interface WorkerTaskRequest {
  readonly id: number;
  readonly moduleUrl: string;
  readonly exportName: string;
  readonly payload: unknown;
}

export interface WorkerTaskResponse {
  readonly id: number;
  readonly ok: boolean;
  readonly result?: unknown;
  readonly error?: string;
}

if (!isMainThread && parentPort !== null) {
  const port = parentPort;
  const cache = new Map<string, (arg: unknown) => unknown>();

  port.on('message', async (req: WorkerTaskRequest) => {
    try {
      const key = `${req.moduleUrl}#${req.exportName}`;
      let fn = cache.get(key);
      if (fn === undefined) {
        const mod = (await import(req.moduleUrl)) as Record<string, unknown>;
        const candidate = mod[req.exportName];
        if (typeof candidate !== 'function') {
          throw new TypeError(`Worker export "${req.exportName}" in "${req.moduleUrl}" is not a function.`);
        }
        fn = candidate as (arg: unknown) => unknown;
        cache.set(key, fn);
      }
      const result = await fn(req.payload);
      const res: WorkerTaskResponse = { id: req.id, ok: true, result };
      port.postMessage(res);
    } catch (err) {
      const res: WorkerTaskResponse = {
        id: req.id,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
      port.postMessage(res);
    }
  });
}
