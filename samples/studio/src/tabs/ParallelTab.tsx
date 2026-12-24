import { createSignal, Show } from 'solid-js';
import type { ProductRecord } from '../data/fakeapi.ts';
import type { WorkerRequest, WorkerResponse } from '../workers/numeric.worker.ts';

export interface ParallelTabProps {
  readonly products: readonly ProductRecord[];
}

const SCALE_SIZE = 200_000;

function makePriceArray(products: readonly ProductRecord[]): Float64Array<ArrayBuffer> {
  const out = new Float64Array(new ArrayBuffer(SCALE_SIZE * 8));
  const len = Math.max(1, products.length);
  for (let i = 0; i < SCALE_SIZE; i++) {
    out[i] = products[i % len]?.price ?? ((i * 37) % 500);
  }
  return out;
}

export function ParallelTab(props: ParallelTabProps) {
  const [threshold, setThreshold] = createSignal(100);
  const [running, setRunning] = createSignal(false);
  const [result, setResult] = createSignal<{
    mainMs: number;
    workerMs: number;
    roundTripMs: number;
    count: number;
    sum: number;
  } | null>(null);

  const runPreview = () => {
    setRunning(true);
    const t = threshold();
    const taxFactor = 1.19;

    const mainInput = makePriceArray(props.products);
    const t0 = performance.now();
    let mainCount = 0;
    let mainSum = 0;
    for (let i = 0; i < mainInput.length; i++) {
      const v = mainInput[i]!;
      if (v > t) {
        mainCount++;
        mainSum += v * taxFactor;
      }
    }
    const mainMs = performance.now() - t0;
    void mainCount;
    void mainSum;

    const workerInput = makePriceArray(props.products);
    const worker = new Worker(new URL('../workers/numeric.worker.ts', import.meta.url), { type: 'module' });
    const tw0 = performance.now();
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      setResult({
        mainMs,
        workerMs: event.data.workerMs,
        roundTripMs: performance.now() - tw0,
        count: event.data.count,
        sum: event.data.sum,
      });
      worker.terminate();
      setRunning(false);
    };
    const payload: WorkerRequest = { buffer: workerInput.buffer, threshold: t, factor: taxFactor };
    worker.postMessage(payload, [payload.buffer]);
  };

  return (
    <section id="panel-workers" role="tabpanel" aria-labelledby="tab-workers" class="tab-panel">
      <div class="tab-intro">
        <div>
          <h2>Batch Pricing Workers</h2>
          <p>Offload heavy numeric transforms off the main thread. In Node.js 24+, <code class="code-inline">@nodelinq/parallel</code> uses <code class="code-inline">worker_threads</code> and <code class="code-inline">SharedArrayBuffer</code>.</p>
        </div>
        <span class="pkg-name">@nodelinq/parallel</span>
      </div>

      <div class="split-grid">
        <div class="surface-panel">
          <div class="controls-row">
            <label class="field">
              <span>Price threshold: ${threshold()}</span>
              <input
                type="range"
                min="20"
                max="400"
                step="20"
                value={threshold()}
                onInput={(e) => setThreshold(Number(e.currentTarget.value))}
              />
            </label>
          </div>
          <div class="controls-row">
            <button type="button" class="btn btn-primary" disabled={running()} onClick={runPreview}>
              {running() ? 'Calculating…' : 'Run 200k price job'}
            </button>
          </div>

          <Show when={result()}>
            {(res) => (
              <div class="metrics-strip">
                <div class="metric">
                  <span class="metric-label">Main Thread</span>
                  <span class="metric-value">{res().mainMs.toFixed(2)} ms</span>
                </div>
                <div class="metric">
                  <span class="metric-label">Worker Compute</span>
                  <span class="metric-value metric-accent">{res().workerMs.toFixed(2)} ms</span>
                </div>
                <div class="metric">
                  <span class="metric-label">Round-Trip</span>
                  <span class="metric-value">{res().roundTripMs.toFixed(2)} ms</span>
                </div>
                <div class="metric">
                  <span class="metric-label">Taxed Revenue</span>
                  <span class="metric-value">${Math.round(res().sum).toLocaleString('en-US')}</span>
                </div>
              </div>
            )}
          </Show>

          <div class="callout">
            Browser preview transfers a <code class="code-inline">Float64Array</code> of {SCALE_SIZE.toLocaleString('en-US')} scaled catalog prices to a Web Worker.
            Run the Node.js <code class="code-inline">worker_threads</code> version via <code class="code-inline">npm --prefix samples/studio run demo:node</code>.
          </div>
        </div>

        <div class="surface-panel">
          <p class="panel-label">Node.js API</p>
          <pre class="code-block">{`import { parallel$, disposeWorkerPool } from '@nodelinq/parallel';

try {
  const taxed = await parallel$(prices, {
    env: { threshold: ${String(threshold())}, factor: 1.19 },
    minParallelSize: 10_000,
  })
    .where((v, env) => v > env.threshold)
    .select((v, env) => v * env.factor)
    .$;
} finally {
  await disposeWorkerPool();
}`}</pre>
        </div>
      </div>
    </section>
  );
}
