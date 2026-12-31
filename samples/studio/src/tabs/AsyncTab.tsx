import { createSignal, For, Show } from 'solid-js';
import { async$, asyncFromBatches } from '@nodelinq/async';
import {
  fetchOrdersPage,
  formatUsd,
  type OrderRecord,
  type ProductRecord,
  type UserRecord,
} from '../data/fakeapi.ts';
import { CodePlayground } from '../lib/CodePlayground.tsx';

export interface AsyncTabProps {
  readonly orders: readonly OrderRecord[];
  readonly users: readonly UserRecord[];
  readonly products: readonly ProductRecord[];
}

export function AsyncTab(props: AsyncTabProps) {
  const [takeCount, setTakeCount] = createSignal(15);
  const [minAmount, setMinAmount] = createSignal(100);
  const [statusFilter, setStatusFilter] = createSignal('all');
  const [streaming, setStreaming] = createSignal(false);
  const [pagesRead, setPagesRead] = createSignal(0);
  const [sourceTag, setSourceTag] = createSignal<'live' | 'fallback' | null>(null);
  const [streamedRows, setStreamedRows] = createSignal<readonly OrderRecord[]>([]);
  const [elapsedMs, setElapsedMs] = createSignal<number | null>(null);
  const [statusText, setStatusText] = createSignal('Ready to stream pages from fakeapi.dev/api/v1/orders.');

  let activeController: AbortController | undefined;
  const MAX_PAGES = 6;
  const PER_PAGE = 25;

  const startStream = async () => {
    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;

    setStreaming(true);
    setPagesRead(0);
    setStreamedRows([]);
    setElapsedMs(null);
    setSourceTag(null);
    setStatusText('Streaming paginated orders from fakeapi.dev…');

    const minCents = minAmount() * 100;
    const status = statusFilter();
    const target = takeCount();
    const t0 = performance.now();
    let usedFallback = false;

    async function* orderPages(): AsyncGenerator<readonly OrderRecord[]> {
      for (let page = 1; page <= MAX_PAGES; page++) {
        controller.signal.throwIfAborted();
        try {
          const res = await fetchOrdersPage(page, PER_PAGE, controller.signal, props.users, props.products);
          setPagesRead(page);
          setSourceTag('live');
          yield res.orders;
          if (res.pagination === 'end') break;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            throw err;
          }
          usedFallback = true;
          setSourceTag('fallback');
          const start = (page - 1) * PER_PAGE;
          const slice = props.orders.slice(start, start + PER_PAGE);
          if (slice.length === 0) break;
          setPagesRead(page);
          yield slice;
        }
      }
    }

    try {
      const results = await asyncFromBatches(orderPages(), { signal: controller.signal })
        .where((o) => o.total_cents >= minCents && (status === 'all' || o.status === status))
        .take(target)
        .toArray();
      const dt = performance.now() - t0;
      setStreamedRows(results);
      setElapsedMs(dt);
      setStatusText(
        `Stopped after ${String(pagesRead())} page(s) (${String(results.length)} matching orders)${usedFallback ? ' · fallback data' : ''}.`,
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setStatusText(`Cancelled after ${String(pagesRead())} page(s).`);
      } else {
        setStatusText(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setStreaming(false);
    }
  };

  return (
    <section id="panel-orders" role="tabpanel" aria-labelledby="tab-orders" class="tab-panel">
      <div class="tab-intro">
        <div>
          <h2>Orders Stream</h2>
          <p>Stream paginated orders from <code class="code-inline">fakeapi.dev</code> and stop early once enough rows match.</p>
        </div>
        <span class="pkg-name">@nodelinq/async</span>
      </div>

      <div class="split-grid">
        <div class="surface-panel">
          <div class="controls-row">
            <label class="field">
              <span>Status</span>
              <select value={statusFilter()} onChange={(e) => setStatusFilter(e.currentTarget.value)}>
                <option value="all">All statuses</option>
                <option value="delivered">delivered</option>
                <option value="pending">pending</option>
                <option value="processing">processing</option>
                <option value="shipped">shipped</option>
                <option value="cancelled">cancelled</option>
              </select>
            </label>
            <label class="field">
              <span>Min order ($)</span>
              <input
                type="number"
                min="0"
                max="2000"
                step="25"
                value={minAmount()}
                onInput={(e) => setMinAmount(Number(e.currentTarget.value) || 0)}
              />
            </label>
            <label class="field">
              <span>take(N): {takeCount()}</span>
              <input
                type="range"
                min="5"
                max="40"
                value={takeCount()}
                onInput={(e) => setTakeCount(Number(e.currentTarget.value))}
              />
            </label>
          </div>

          <div class="controls-row">
            <button type="button" class="btn btn-primary" disabled={streaming()} onClick={() => void startStream()}>
              {streaming() ? 'Streaming…' : 'Stream orders'}
            </button>
            <button type="button" class="btn btn-danger" disabled={!streaming()} onClick={() => activeController?.abort()}>
              Cancel
            </button>
            <Show when={sourceTag()}>
              <span class={sourceTag() === 'live' ? 'badge badge-accent' : 'badge badge-warn'}>
                {sourceTag() === 'live' ? 'LIVE API' : 'FALLBACK'}
              </span>
            </Show>
          </div>

          <div class="metrics-strip">
            <div class="metric">
              <span class="metric-label">Pages Fetched</span>
              <span class="metric-value metric-accent">{pagesRead()} / {MAX_PAGES}</span>
            </div>
            <div class="metric">
              <span class="metric-label">Orders Matched</span>
              <span class="metric-value">{streamedRows().length}</span>
            </div>
            <div class="metric">
              <span class="metric-label">Elapsed</span>
              <span class="metric-value">{elapsedMs() !== null ? `${elapsedMs()!.toFixed(0)} ms` : '—'}</span>
            </div>
          </div>

          <div class="callout" aria-live="polite">{statusText()}</div>

          <Show when={streamedRows().length > 0}>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Customer</th>
                    <th>Product</th>
                    <th>Status</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={streamedRows().slice(0, 12)} keyed={(row) => row.id}>
                    {(row) => (
                      <tr>
                        <td>{row().code}</td>
                        <td>{row().customer_name}</td>
                        <td>{row().product_title}</td>
                        <td>{row().status}</td>
                        <td>{formatUsd(row().total_cents)}</td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
          </Show>
        </div>

        <div class="surface-panel">
          <CodePlayground
            label="Try @nodelinq/async live (Ctrl+Enter)"
            initialCode={`// Available: async$, asyncFromBatches, orders
return await async$(orders)
  .where((o) => o.total_cents >= 10000)
  .take(5)
  .select((o) => ({ code: o.code, status: o.status, total: o.total_cents / 100 }))
  .toArray();`}
            scope={{ async$, asyncFromBatches, orders: props.orders }}
          />
          <div class="callout">
            Pages are fetched sequentially (`per_page=25`) and stop immediately after <strong>take({takeCount()})</strong>
            completes, avoiding unnecessary API requests.
          </div>
        </div>
      </div>
    </section>
  );
}
