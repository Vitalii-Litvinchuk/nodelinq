import { createEffect, createSignal, For, onSettled } from 'solid-js';
import { $ } from '@nodelinq/core';
import { createLiveCollection, createLiveParam } from '@nodelinq/live';
import { formatUsd, type OrderRecord } from '../data/fakeapi.ts';
import { CodePlayground } from '../lib/CodePlayground.tsx';
import { useLiveView } from '../lib/use-live-view.ts';

export interface LiveTabProps {
  readonly orders: readonly OrderRecord[];
}

export function LiveTab(props: LiveTabProps) {
  const collection = createLiveCollection<OrderRecord, number>((r) => r.id);
  collection.setMany(props.orders);

  const minTotalParam = createLiveParam(0);
  const topView = collection
    .live()
    .withParam('minTotal', minTotalParam)
    .where((r, p) => r.total_cents >= p.minTotal)
    .orderByDescending((r) => r.total_cents)
    .take(12)
    .build();

  const rows = useLiveView(topView);

  const [orderCount, setOrderCount] = createSignal(collection.size);
  const [minTotalDollars, setMinTotalDollars] = createSignal(0);
  const [liveMs, setLiveMs] = createSignal<number | null>(null);
  const [fullRecomputeMs, setFullRecomputeMs] = createSignal<number | null>(null);
  const [mutations, setMutations] = createSignal(0);
  const [notifications, setNotifications] = createSignal(0);
  const [running, setRunning] = createSignal(false);

  let nextSyntheticId = 10_000;
  let timer: ReturnType<typeof setInterval> | undefined;

  createEffect(
    () => props.orders,
    (orders) => {
      collection.clear();
      collection.setMany(orders);
      setOrderCount(collection.size);
    },
  );

  onSettled(() => {
    const unsub = topView.subscribe(() => setNotifications((n) => n + 1));
    return () => {
      unsub();
      if (timer !== undefined) clearInterval(timer);
    };
  });

  const applyParam = (dollars: number) => {
    setMinTotalDollars(dollars);
    const t0 = performance.now();
    minTotalParam.set(dollars * 100);
    setLiveMs(performance.now() - t0);
  };

  const measureFull = (minCents: number): number => {
    const all = Array.from(collection.values());
    const t0 = performance.now();
    const out = $(all).where((r) => r.total_cents >= minCents).orderByDescending((r) => r.total_cents).take(12).toArray();
    void out.length;
    return performance.now() - t0;
  };

  const patchOrders = (count: number) => {
    const keys = Array.from(collection.values()).map((o) => o.id);
    if (keys.length === 0) return;
    const t0 = performance.now();
    collection.batch(() => {
      for (let i = 0; i < count; i++) {
        const key = keys[Math.floor(Math.random() * keys.length)]!;
        const current = collection.get(key);
        if (current !== undefined) {
          collection.patch(key, { total_cents: current.total_cents + Math.round(Math.random() * 15_000) });
        }
      }
    });
    setLiveMs(performance.now() - t0);
    setFullRecomputeMs(measureFull(minTotalParam.get()));
    setMutations((n) => n + count);
  };

  const addOrder = () => {
    const sample = props.orders[0];
    const id = nextSyntheticId++;
    const t0 = performance.now();
    collection.set({
      id,
      code: `ORD-${String(id)}`,
      user_id: sample?.user_id ?? 1,
      customer_name: sample?.customer_name ?? 'New Customer',
      country_code: sample?.country_code ?? 'US',
      category: sample?.category ?? 'electronics',
      product_title: sample?.product_title ?? 'Express Order',
      status: 'processing',
      payment_method: 'credit_card',
      total_cents: 50_000 + Math.round(Math.random() * 300_000),
      created_at: new Date().toISOString().slice(0, 10),
    });
    setLiveMs(performance.now() - t0);
    setOrderCount(collection.size);
    setFullRecomputeMs(measureFull(minTotalParam.get()));
    setMutations((n) => n + 1);
  };

  const toggleFeed = () => {
    if (running()) {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
      setRunning(false);
    } else {
      setRunning(true);
      timer = setInterval(() => patchOrders(1), 200);
    }
  };

  const reset = () => {
    if (timer !== undefined) {
      clearInterval(timer);
      timer = undefined;
      setRunning(false);
    }
    collection.clear();
    collection.setMany(props.orders);
    setOrderCount(collection.size);
    minTotalParam.set(0);
    setMinTotalDollars(0);
    setMutations(0);
    setNotifications(0);
    setLiveMs(null);
    setFullRecomputeMs(null);
  };

  const suppressed = () => Math.max(0, mutations() - notifications());

  return (
    <section id="panel-live" role="tabpanel" aria-labelledby="tab-live" class="tab-panel">
      <div class="tab-intro">
        <div>
          <h2>Live Top Orders</h2>
          <p>Top 12 highest orders out of {orderCount()}.</p>
        </div>
        <span class="pkg-name">@nodelinq/live</span>
      </div>

      <div class="split-grid">
        <div class="surface-panel">
          <div class="controls-row">
            <label class="field">
              <span>Min total: ${minTotalDollars()}</span>
              <input
                type="range"
                min="0"
                max="1500"
                step="50"
                value={minTotalDollars()}
                onInput={(e) => applyParam(Number(e.currentTarget.value))}
              />
            </label>
          </div>
          <div class="controls-row">
            <button type="button" class="btn btn-primary" onClick={addOrder}>Add order</button>
            <button type="button" class="btn" onClick={() => patchOrders(1)}>Update 1</button>
            <button type="button" class="btn" onClick={() => patchOrders(25)}>Burst 25</button>
            <button type="button" class={running() ? 'btn btn-danger' : 'btn'} onClick={toggleFeed}>
              {running() ? 'Stop feed' : 'Live feed (5/s)'}
            </button>
            <button type="button" class="btn" onClick={reset}>Reset</button>
          </div>

          <div class="metrics-strip">
            <div class="metric">
              <span class="metric-label">Live Update</span>
              <span class="metric-value metric-accent">{liveMs() !== null ? `${liveMs()!.toFixed(3)} ms` : '—'}</span>
            </div>
            <div class="metric">
              <span class="metric-label">Full Scan</span>
              <span class="metric-value">{fullRecomputeMs() !== null ? `${fullRecomputeMs()!.toFixed(3)} ms` : '—'}</span>
            </div>
            <div class="metric">
              <span class="metric-label">Changes / Renders</span>
              <span class="metric-value">{mutations()} / {notifications()}</span>
            </div>
            <div class="metric">
              <span class="metric-label">Skipped</span>
              <span class="badge badge-accent">{suppressed()}</span>
            </div>
          </div>

          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Country</th>
                  <th>Status</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                <For each={rows()} keyed={(row) => row.id}>
                  {(row) => (
                    <tr>
                      <td>{row().code}</td>
                      <td>{row().customer_name}</td>
                      <td>{row().country_code}</td>
                      <td>{row().status}</td>
                      <td>{formatUsd(row().total_cents)}</td>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
        </div>

        <div class="surface-panel">
          <CodePlayground
            label="Try @nodelinq/live live (Ctrl+Enter)"
            initialCode={`// Create a keyed collection indexed by order id
const col = createLiveCollection((r) => r.id);
// Load current orders into the live collection
col.setMany(orders);
// Reactive threshold parameter (no hidden closures)
const minP = createLiveParam(10000);
// Build an incremental Top-5 query view
const view = col.live()
  // Attach minP as params.min
  .withParam('min', minP)
  // Keep orders at or above the active threshold
  .where((r, p) => r.total_cents >= p.min)
  // Sort highest total first inside the B-Tree index
  .orderByDescending((r) => r.total_cents)
  // Cap output to the Top 5 orders
  .take(5)
  // Materialize the live view handle
  .build();
// Read initial Top-5 order codes
const before = view.snapshot().map((r) => r.code);
// Raise threshold — view updates incrementally
minP.set(50000);
// Read updated Top-5 order codes
const after = view.snapshot().map((r) => r.code);
// Unsubscribe and release internal index listeners
view.dispose();
// Return both snapshots for comparison
return { before, after };`}
            scope={{ createLiveCollection, createLiveParam, orders: props.orders }}
          />
          <div class="callout">
            Use <code class="code-inline">LiveCollection</code> when rows update frequently and only a small slice is displayed.
          </div>
        </div>
      </div>
    </section>
  );
}
