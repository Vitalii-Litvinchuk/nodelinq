import { createMemo, createSignal, Errored, For, onSettled, Show } from 'solid-js';
import { clearOpsCache, loadOpsDataset, type FetchMode, type OpsDataset } from './data/fakeapi.ts';
import { readHashTab, SHOWCASE_TABS, writeHashTab, type TabId } from './lib/hash-tab.ts';
import { AsyncTab } from './tabs/AsyncTab.tsx';
import { CoreTab } from './tabs/CoreTab.tsx';
import { EslintTab } from './tabs/EslintTab.tsx';
import { GridTab } from './tabs/GridTab.tsx';
import { LiveTab } from './tabs/LiveTab.tsx';
import { ParallelTab } from './tabs/ParallelTab.tsx';
import { QueryableTab } from './tabs/QueryableTab.tsx';

const ORDER_LIMITS = [25, 50, 100, 200] as const;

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
  const [limit, setLimit] = createSignal<number>(100);
  const [dataset, setDataset] = createSignal<OpsDataset | null>(null);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal<string | null>(null);
  const [cacheNotice, setCacheNotice] = createSignal<string | null>(null);

  let activeController: AbortController | undefined;

  const activePkg = createMemo(() => SHOWCASE_TABS.find((t) => t.id === activeTab())?.pkg ?? '@nodelinq/core');
  const activeNpmUrl = createMemo(() => `https://www.npmjs.com/package/${activePkg()}`);

  const syncData = async (nextLimit: number, mode: FetchMode) => {
    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;
    setLoading(true);
    setError(null);
    setCacheNotice(null);
    try {
      const next = await loadOpsDataset({ limit: nextLimit, mode, signal: controller.signal });
      setDataset(next);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLimitChange = (nextLimit: number) => {
    setLimit(nextLimit);
    void syncData(nextLimit, 'cached');
  };

  const handleClearCache = () => {
    clearOpsCache();
    setCacheNotice('Local cache cleared.');
    void syncData(limit(), 'refresh');
  };

  onSettled(() => {
    void syncData(limit(), 'cached');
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
    <Errored
      fallback={(err, reset) => (
        <div class="studio-shell">
          <div class="surface-panel" role="alert">
            <p class="panel-label">Unexpected error</p>
            <p>{err() instanceof Error ? (err() as Error).message : String(err())}</p>
            <button type="button" class="btn btn-primary btn-sm" onClick={reset}>
              Retry
            </button>
          </div>
        </div>
      )}
    >
    <div class="studio-shell">
      <header class="studio-topbar">
        <nav class="step-nav" role="tablist" aria-label="Workspace sections">
          <For each={SHOWCASE_TABS} keyed={(t) => t.id}>
            {(tab, idx) => (
              <button
                id={`tab-${tab().id}`}
                type="button"
                role="tab"
                class="step-tab"
                aria-selected={activeTab() === tab().id ? 'true' : 'false'}
                aria-controls={`panel-${tab().id}`}
                tabindex={activeTab() === tab().id ? 0 : -1}
                onClick={() => selectTab(tab().id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx())}
              >
                <span class="step-num">{tab().step}</span>
                <span>{tab().label}</span>
              </button>
            )}
          </For>
        </nav>

        <div class="dataset-controls">
          <Show when={dataset()}>
            {(ds) => (
              <span class={originBadgeClass(ds().origin)} title={ds().note}>
                {originLabel(ds().origin)} · {ds().orders.length}
              </span>
            )}
          </Show>
          <select
            class="limit-select"
            aria-label="Row limit"
            value={limit()}
            disabled={loading()}
            onChange={(e) => handleLimitChange(Number(e.currentTarget.value))}
          >
            <For each={ORDER_LIMITS} keyed={(n) => n}>{(n) => <option value={n()}>{n()} rows</option>}</For>
          </select>
          <button
            type="button"
            class="btn btn-sm"
            disabled={loading()}
            onClick={() => void syncData(limit(), 'refresh')}
          >
            {loading() ? 'Syncing…' : 'Refresh'}
          </button>
          <button
            type="button"
            class="btn btn-sm"
            disabled={loading()}
            onClick={handleClearCache}
          >
            Clear cache
          </button>
        </div>
      </header>

      <main class="studio-main">
        <Show when={error()}>
          <div class="callout callout-danger" style={{ 'margin-bottom': '14px' }}>{error()}</div>
        </Show>
        <Show when={cacheNotice()}>
          <div class="callout" style={{ 'margin-bottom': '14px' }} aria-live="polite">{cacheNotice()}</div>
        </Show>

        <Show
          when={dataset()}
          fallback={
            <div class="surface-panel" aria-live="polite">
              <p class="panel-label">Loading</p>
              <p style={{ margin: 0, color: 'var(--ink-muted)' }}>Fetching data from fakeapi.dev…</p>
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
              <div class="tab-host">
                <div class="tab-pane" data-active={activeTab() === 'catalog' ? 'true' : 'false'}>
                  <CoreTab products={ds().products} />
                </div>
                <div class="tab-pane" data-active={activeTab() === 'orders' ? 'true' : 'false'}>
                  <AsyncTab orders={ds().orders} users={ds().users} products={ds().products} />
                </div>
                <div class="tab-pane" data-active={activeTab() === 'sql' ? 'true' : 'false'}>
                  <QueryableTab orders={ds().orders} origin={ds().origin} />
                </div>
                <div class="tab-pane" data-active={activeTab() === 'live' ? 'true' : 'false'}>
                  <LiveTab orders={ds().orders} />
                </div>
                <div class="tab-pane" data-active={activeTab() === 'workers' ? 'true' : 'false'}>
                  <ParallelTab products={ds().products} />
                </div>
                <div class="tab-pane" data-active={activeTab() === 'lint' ? 'true' : 'false'}>
                  <EslintTab />
                </div>
                <div class="tab-pane" data-active={activeTab() === 'grid' ? 'true' : 'false'}>
                  <GridTab orders={ds().orders} />
                </div>
              </div>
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
          <a href={activeNpmUrl()} target="_blank" rel="noreferrer">
            npm ({activePkg()})
          </a>
        </span>
      </footer>
    </div>
    </Errored>
  );
}
