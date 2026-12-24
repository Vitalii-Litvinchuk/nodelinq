/**
 * Standard browser Web Worker preview illustrating the same off-main-thread
 * numeric filter+sum pattern that @nodelinq/parallel accelerates on Node.js worker_threads.
 */

export interface WorkerRequest {
  readonly buffer: ArrayBuffer;
  readonly threshold: number;
  readonly factor: number;
}

export interface WorkerResponse {
  readonly count: number;
  readonly sum: number;
  readonly workerMs: number;
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { buffer, threshold, factor } = event.data;
  const input = new Float64Array(buffer);
  const t0 = performance.now();
  let count = 0;
  let sum = 0;
  for (let i = 0; i < input.length; i++) {
    const val = input[i]!;
    if (val > threshold) {
      count++;
      sum += val * factor;
    }
  }
  const workerMs = performance.now() - t0;
  const response: WorkerResponse = { count, sum, workerMs };
  self.postMessage(response);
};
