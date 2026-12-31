import { createMemo, createSignal, For, onSettled, Show } from 'solid-js';
import type { OrderStatusKind } from '../../../shared/config.ts';
import type { ClearedOrderRecord } from '../../../shared/contracts.ts';
import { fetchAnalyticsApi, type AnalyticsPayload } from '../api/clearflow-client.ts';
import { formatMerchantName, formatWholeUsd, STATUS_LABELS } from '../lib/presentation.ts';

export interface ReportsViewProps {
  readonly orders: readonly ClearedOrderRecord[];
}

const STATUS_COLORS: Readonly<Record<OrderStatusKind, string>> = {
  approved: 'var(--cf-ok)',
  settled: 'var(--cf-ok)',
  review: 'var(--cf-accent)',
  flagged: 'var(--cf-warn)',
  blocked: 'var(--cf-danger)',
  pending: 'var(--cf-ink-muted)',
};

function computeReportSummary(list: readonly ClearedOrderRecord[]) {
  let totalCents = 0;
  let approvedCount = 0;
  let riskSum = 0;
  for (const o of list) {
    totalCents += o.usdCents;
    if (o.status === 'approved' || o.status === 'settled') approvedCount++;
    riskSum += o.riskScore;
  }
  const len = list.length;
  return {
    totalOrders: len,
    totalCents,
    avgOrderCents: len > 0 ? Math.round(totalCents / len) : 0,
    approvalRate: len > 0 ? Math.round((approvedCount / len) * 100) : 0,
    avgRisk: len > 0 ? Math.round((riskSum / len) * 100) : 0,
  };
}

function computeStatusBreakdown(orders: readonly ClearedOrderRecord[]) {
  const counts = new Map<OrderStatusKind, number>();
  for (const o of orders) {
    counts.set(o.status, (counts.get(o.status) ?? 0) + 1);
  }
  const total = Math.max(1, orders.length);
  return Array.from(counts.entries())
    .map(([status, count]) => ({
      status,
      label: STATUS_LABELS[status],
      count,
      pct: Math.round((count / total) * 100),
      color: STATUS_COLORS[status],
    }))
    .sort((a, b) => b.count - a.count);
}

function computeMerchantRows(orders: readonly ClearedOrderRecord[]) {
  const map = new Map<string, { merchantId: string; count: number; cents: number; blocked: number }>();
  for (const o of orders) {
    const existing = map.get(o.merchantId) ?? { merchantId: o.merchantId, count: 0, cents: 0, blocked: 0 };
    existing.count++;
    existing.cents += o.usdCents;
    if (o.status === 'blocked') existing.blocked++;
    map.set(o.merchantId, existing);
  }
  return Array.from(map.values()).sort((a, b) => b.cents - a.cents);
}

export function ReportsView(props: ReportsViewProps) {
  const [analytics, setAnalytics] = createSignal<AnalyticsPayload | null>(null);
  const [error, setError] = createSignal<string | null>(null);

  const loadReports = (signal?: AbortSignal): void => {
    setError(null);
    void fetchAnalyticsApi(signal)
      .then((data) => {
        if (signal?.aborted) return;
        setAnalytics(data);
      })
      .catch((err: unknown) => {
        if (signal?.aborted) return;
        setError(err instanceof Error ? err.message : 'Unable to load reports.');
      });
  };

  onSettled(() => {
    const controller = new AbortController();
    loadReports(controller.signal);
    return () => controller.abort();
  });

  const summary = createMemo(() => computeReportSummary(props.orders));
  const statusBreakdown = createMemo(() => computeStatusBreakdown(props.orders));
  const merchantRows = createMemo(() => computeMerchantRows(props.orders));
  const maxCountryVolume = createMemo(() =>
    (analytics()?.countries ?? []).reduce((max, r) => Math.max(max, r.totalUsdCents), 1),
  );

  return (
    <div style={{ display: 'flex', 'flex-direction': 'column', gap: '16px' }}>
      <div class="cf-summary-grid">
        <div class="cf-stat-card">
          <span class="cf-stat-label">Total Orders</span>
          <span class="cf-stat-value">{summary().totalOrders}</span>
          <span class="cf-stat-sub">Active in workspace</span>
        </div>
        <div class="cf-stat-card">
          <span class="cf-stat-label">Total Volume</span>
          <span class="cf-stat-value">{formatWholeUsd(summary().totalCents)}</span>
          <span class="cf-stat-sub">Avg {formatWholeUsd(summary().avgOrderCents)} / order</span>
        </div>
        <div class="cf-stat-card">
          <span class="cf-stat-label">Approval Rate</span>
          <span class="cf-stat-value">{summary().approvalRate}%</span>
          <span class="cf-stat-sub">Orders cleared or settled</span>
        </div>
        <div class="cf-stat-card">
          <span class="cf-stat-label">Average Risk</span>
          <span class="cf-stat-value">{summary().avgRisk}</span>
          <span class="cf-stat-sub">Out of 100</span>
        </div>
      </div>

      <Show when={error()}>
        <div class="cf-banner">
          <span>{error()}</span>
          <button type="button" class="cf-btn cf-btn-sm" onClick={() => loadReports()}>
            Retry
          </button>
        </div>
      </Show>

      <div class="cf-reports-grid">
        <section class="cf-panel">
          <h2 class="cf-panel-title">Volume by Country</h2>
          <Show
            when={analytics() && analytics()!.countries.length > 0}
            fallback={<span class="cf-cell-sub">No country volume data yet.</span>}
          >
            <div class="cf-bar-list">
              <For each={analytics()!.countries} keyed={(row) => row.country}>
                {(row) => (
                  <div class="cf-bar-row">
                    <div class="cf-bar-meta">
                      <span>
                        <strong class="cf-mono">{row().country}</strong>{' '}
                        <span class="cf-cell-sub">· {row().orderCount} order{row().orderCount === 1 ? '' : 's'}</span>
                      </span>
                      <strong>{formatWholeUsd(row().totalUsdCents)}</strong>
                    </div>
                    <div class="cf-bar-track">
                      <div
                        class="cf-bar-fill"
                        style={{ width: `${String(Math.max(4, Math.round((row().totalUsdCents / maxCountryVolume()) * 100)))}%` }}
                      />
                    </div>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </section>

        <section class="cf-panel">
          <h2 class="cf-panel-title">Orders by Status</h2>
          <Show
            when={statusBreakdown().length > 0}
            fallback={<span class="cf-cell-sub">No orders to summarize yet.</span>}
          >
            <div class="cf-bar-list">
              <For each={statusBreakdown()} keyed={(item) => item.status}>
                {(item) => (
                  <div class="cf-bar-row">
                    <div class="cf-bar-meta">
                      <span>{item().label}</span>
                      <span>
                        <strong>{item().count}</strong> <span class="cf-cell-sub">({item().pct}%)</span>
                      </span>
                    </div>
                    <div class="cf-bar-track">
                      <div
                        class="cf-bar-fill"
                        style={{
                          width: `${String(Math.max(4, item().pct))}%`,
                          background: item().color,
                        }}
                      />
                    </div>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </section>
      </div>

      <section class="cf-panel">
        <h2 class="cf-panel-title">Volume by Merchant</h2>
        <div class="cf-grid-scroll">
          <table class="cf-table">
            <thead>
              <tr>
                <th>Merchant</th>
                <th>Orders</th>
                <th>Volume</th>
                <th>Blocked</th>
              </tr>
            </thead>
            <tbody>
              <For each={merchantRows()} keyed={(m) => m.merchantId}>
                {(m) => (
                  <tr>
                    <td class="cf-cell-primary">{formatMerchantName(m().merchantId)}</td>
                    <td class="cf-mono">{m().count}</td>
                    <td class="cf-mono">{formatWholeUsd(m().cents)}</td>
                    <td>
                      <Show when={m().blocked > 0} fallback={<span class="cf-cell-sub">0</span>}>
                        <span class="cf-pill cf-pill-danger">{m().blocked}</span>
                      </Show>
                    </td>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
