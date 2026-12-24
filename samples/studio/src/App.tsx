import { createSignal, For, onSettled, Show } from 'solid-js';
import { loadOpsDataset, type OpsDataset } from './data/fakeapi.ts';
import { readHashTab, SHOWCASE_TABS, writeHashTab, type TabId } from './lib/hash-tab.ts';
import { AsyncTab } from './tabs/AsyncTab.tsx';
import { CoreTab } from './tabs/CoreTab.tsx';
import { EslintTab } from './tabs/EslintTab.tsx';
import { LiveTab } from './tabs/LiveTab.tsx';
import { ParallelTab } from './tabs/ParallelTab.tsx';
import { QueryableTab } from './tabs/QueryableTab.tsx';

function originBadgeClass(origin: OpsDataset['origin']): string {
  if (origin === 'live') return 'badge badge-accent';
  if (origin === 'cache') return 'badge';
  return 'badge badge-warn';
}

function originLabel(origin: OpsDataset['origin']): string {
  if (origin === 'live') return 'fakeapi.dev · Live';
  if (origin === 'cache') return 'fakeapi.dev · Cached';
  return 'Offline fallback';
}

export function App() {
  const [activeTab, setActiveTab] = createSignal<TabId>(readHashTab());
  const [dataset, setDataset] = createSignal<OpsDataset | null>(null);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal<string | null>(null);

  let activeController: AbortController | undefined;

  const syncData = async (forceRefresh: boolean) => {
    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;
    setLoading(true);
    setError(null);
    try {
      const next = await loadOpsDataset({ forceRefresh, signal: controller.signal });
      setDataset(next);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setLoading(false);
    }
  };

  onSettled(() => {
    void syncData(false);
    const onHash = () => setActiveTab(readHashTab());
    window.addEventListener('hashchange', onHash);
    return () => {
      activeController?.abort();
      window.removeEventListener('hashchange', onHash);
    };
  });

  const selectTab = (id: TabId) => {
    setActiveTab(id);
    writeHashTab(id);
  };

  const handleTabKeyDown = (event: KeyboardEvent, index: number) => {
    let nextIndex = -1;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % SHOWCASE_TABS.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + SHOWCASE_TABS.length) % SHOWCASE_TABS.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = SHOWCASE_TABS.length - 1;
    if (nextIndex === -1) return;
    event.preventDefault();
    const nextTab = SHOWCASE_TABS[nextIndex]!;
    selectTab(nextTab.id);
    document.getElementById(`tab-${nextTab.id}`)?.focus();
  };

  return (
    <div class="studio-shell">
      <header class="studio-header">
        <div>
          <h1 class="studio-title">NodeLINQ Ops</h1>
          <p class="studio-subtitle">Catalog, orders, SQL queries, and live updates on real commerce data.</p>
        </div>
        <div class="controls-row">
          <Show when={dataset()}>
            {(ds) => (
              <span class={originBadgeClass(ds().origin)} title={ds().note}>
                {originLabel(ds().origin)} · {ds().orders.length} orders
              </span>
            )}
          </Show>
          <button
            type="button"
            class="btn"
            disabled={loading()}
            onClick={() => void syncData(true)}
          >
            {loading() ? 'Syncing...' : 'Refresh'}
          </button>
        </div>
      </header>

      <nav class="step-nav" role="tablist" aria-label="Workspace sections">
        <For each={SHOWCASE_TABS}>
          {(tab, idx) => (
            <button
              id={`tab-${tab.id}`}
              type="button"
              role="tab"
              class="step-tab"
              aria-selected={activeTab() === tab.id ? 'true' : 'false'}
              aria-controls={`panel-${tab.id}`}
              tabindex={activeTab() === tab.id ? 0 : -1}
              onClick={() => selectTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx())}
            >
              <span class="step-num">{tab.step}</span>
              <span>{tab.label}</span>
            </button>
          )}
        </For>
      </nav>

      <main>
        <Show when={error()}>
          <div class="callout callout-danger">{error()}</div>
        </Show>

        <Show
          when={dataset()}
          fallback={
            <div class="surface-panel" aria-live="polite">
              <p class="panel-label">Loading</p>
              <p style={{ margin: 0, color: 'var(--ink-muted)' }}>Fetching catalog, users, and orders from fakeapi.dev…</p>
            </div>
          }
        >
          {(ds) => (
            <>
              <Show when={ds().origin === 'fallback'}>
                <div class="callout callout-warn" style={{ 'margin-bottom': '14px' }}>
                  {ds().note}
                </div>
              </Show>
              <Show when={activeTab() === 'catalog'}>
                <CoreTab products={ds().products} />
              </Show>
              <Show when={activeTab() === 'orders'}>
                <AsyncTab orders={ds().orders} users={ds().users} products={ds().products} />
              </Show>
              <Show when={activeTab() === 'sql'}>
                <QueryableTab orders={ds().orders} origin={ds().origin} />
              </Show>
              <Show when={activeTab() === 'live'}>
                <LiveTab orders={ds().orders} />
              </Show>
              <Show when={activeTab() === 'workers'}>
                <ParallelTab products={ds().products} />
              </Show>
              <Show when={activeTab() === 'lint'}>
                <EslintTab />
              </Show>
            </>
          )}
        </Show>
      </main>

      <footer class="studio-footer">
        <span>Data: <a href="https://fakeapi.dev" target="_blank" rel="noreferrer">fakeapi.dev</a></span>
        <span>
          <a href="https://github.com/Vitalii-Litvinchuk/nodelinq" target="_blank" rel="noreferrer">
            GitHub
          </a>
          {' · '}
          <a href="https://www.npmjs.com/package/@nodelinq/core" target="_blank" rel="noreferrer">
            npm
          </a>
        </span>
      </footer>
    </div>
  );
}
