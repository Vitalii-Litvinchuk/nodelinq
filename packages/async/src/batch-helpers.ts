/**
 * Low-level async micro-batch utilities:
 * - isThenable(): enables synchronous fast paths without extra microtask hops.
 * - mapBoundedConcurrency(): bounded worker-slot pool honoring AbortSignal and order mode.
 */

/** Detect whether a runtime value is a Promise / thenable object. */
export function isThenable<T>(value: T | PromiseLike<T>): value is PromiseLike<T> {
  return (
    value !== null &&
    (typeof value === 'object' || typeof value === 'function') &&
    typeof (value as { then?: unknown }).then === 'function'
  );
}

/**
 * Transform a batch with at most `concurrency` in-flight async operations.
 * Preserves input order when mode is 'ordered'; emits completion order when 'unordered'.
 */
export async function mapBoundedConcurrency<T, R>(
  batch: readonly T[],
  selector: (item: T, index: number, signal?: AbortSignal) => R | Promise<R>,
  startIndex: number,
  concurrency: number,
  mode: 'ordered' | 'unordered',
  signal?: AbortSignal,
): Promise<R[]> {
  const limit = Math.max(1, Math.min(concurrency, batch.length));
  if (mode === 'unordered') {
    const unorderedOut: R[] = [];
    let cursor = 0;
    const worker = async (): Promise<void> => {
      while (cursor < batch.length) {
        signal?.throwIfAborted();
        const local = cursor++;
        const raw = selector(batch[local] as T, startIndex + local, signal);
        const value = isThenable(raw) ? await raw : raw;
        unorderedOut.push(value);
      }
    };
    const workers: Promise<void>[] = [];
    for (let i = 0; i < limit; i++) {
      workers.push(worker());
    }
    await Promise.all(workers);
    return unorderedOut;
  }

  const orderedOut: R[] = new Array<R>(batch.length);
  let cursor = 0;
  const worker = async (): Promise<void> => {
    while (cursor < batch.length) {
      signal?.throwIfAborted();
      const local = cursor++;
      const raw = selector(batch[local] as T, startIndex + local, signal);
      orderedOut[local] = isThenable(raw) ? await raw : raw;
    }
  };
  const workers: Promise<void>[] = [];
  for (let i = 0; i < limit; i++) {
    workers.push(worker());
  }
  await Promise.all(workers);
  return orderedOut;
}
