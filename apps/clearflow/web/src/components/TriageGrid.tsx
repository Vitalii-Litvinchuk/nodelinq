import { createMemo, createSignal, For, Show } from 'solid-js';
import type { GridRowView } from '@nodelinq/grid';
import {
  HistoryAvailability,
  RequestPhase,
  type HistoryAvailabilityKind,
  type OrderStatusKind,
  type RequestPhaseKind,
} from '../../../shared/config.ts';
import type { TriageRow } from '../../../shared/contracts.ts';
import {
  EDITABLE_STATUS_OPTIONS,
  formatExactUsd,
  formatMerchantName,
  riskColor,
  riskLabel,
  STATUS_LABELS,
  statusPillClass,
} from '../lib/presentation.ts';

export type OrderTabFilter = 'needs-review' | 'high-risk' | 'approved' | 'blocked' | 'all';
export type SortField = 'id' | 'customerName' | 'amountUsd' | 'riskScore' | 'status';
export type SortDirection = 'asc' | 'desc';

export interface TriageGridProps {
  readonly rows: readonly GridRowView<TriageRow>[];
  readonly dirtyCount: number;
  readonly undoState: HistoryAvailabilityKind;
  readonly redoState: HistoryAvailabilityKind;
  readonly commitPhase: RequestPhaseKind;
  readonly selectedOrderId: string | null;
  readonly onSelectOrder: (rowId: string) => void;
  readonly onEditStatus: (rowId: string, status: OrderStatusKind) => Promise<void> | void;
  readonly onBulkDecision: (rowIds: readonly string[], status: OrderStatusKind) => Promise<void> | void;
  readonly onOpenNewOrder: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onDiscard: () => void;
  readonly onCommit: () => void;
}

const TAB_ITEMS: readonly { readonly id: OrderTabFilter; readonly label: string }[] = [
  { id: 'needs-review', label: 'Needs Review' },
  { id: 'high-risk', label: 'High Risk' },
  { id: 'approved', label: 'Approved' },
  { id: 'blocked', label: 'Blocked' },
  { id: 'all', label: 'All Orders' },
];

const RISK_FILTER_OPTIONS = [
  { value: '0', label: 'Any risk' },
  { value: '0.45', label: 'Medium & up (45+)' },
  { value: '0.72', label: 'High risk only (72+)' },
] as const;

function matchesTab(row: TriageRow, tab: OrderTabFilter): boolean {
  if (tab === 'needs-review') return row.status === 'pending' || row.status === 'review' || row.status === 'flagged';
  if (tab === 'high-risk') return row.riskScore >= 0.72;
  if (tab === 'approved') return row.status === 'approved' || row.status === 'settled';
  if (tab === 'blocked') return row.status === 'blocked';
  return true;
}

function computeTabCounts(rows: readonly GridRowView<TriageRow>[]): Record<OrderTabFilter, number> {
  const out: Record<OrderTabFilter, number> = {
    'needs-review': 0,
    'high-risk': 0,
    approved: 0,
    blocked: 0,
    all: rows.length,
  };
  for (const rv of rows) {
    const r = rv.data;
    if (matchesTab(r, 'needs-review')) out['needs-review']++;
    if (matchesTab(r, 'high-risk')) out['high-risk']++;
    if (matchesTab(r, 'approved')) out.approved++;
    if (matchesTab(r, 'blocked')) out.blocked++;
  }
  return out;
}

function filterAndSortRows(
  rows: readonly GridRowView<TriageRow>[],
  tab: OrderTabFilter,
  query: string,
  country: string,
  minRisk: number,
  field: SortField,
  dir: SortDirection,
): GridRowView<TriageRow>[] {
  const q = query.trim().toLowerCase();
  const list = rows.filter((rv) => {
    const r = rv.data;
    if (!matchesTab(r, tab)) return false;
    if (country !== 'ALL' && r.country !== country) return false;
    if (r.riskScore < minRisk) return false;
    if (q.length === 0) return true;
    const hay = `${r.id} ${r.customerName} ${r.merchantId} ${r.country} ${r.note}`.toLowerCase();
    return hay.includes(q);
  });

  list.sort((a, b) => {
    const av = a.data[field];
    const bv = b.data[field];
    const cmp = typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv));
    return dir === 'asc' ? cmp : -cmp;
  });
  return list;
}

function nextSortDirection(currentField: SortField, currentDir: SortDirection, nextField: SortField): SortDirection {
  if (currentField === nextField) return currentDir === 'asc' ? 'desc' : 'asc';
  return nextField === 'customerName' || nextField === 'id' || nextField === 'status' ? 'asc' : 'desc';
}

export function TriageGrid(props: TriageGridProps) {
  const [activeTab, setActiveTab] = createSignal<OrderTabFilter>('all');
  const [searchQuery, setSearchQuery] = createSignal('');
  const [countryFilter, setCountryFilter] = createSignal('ALL');
  const [minRiskFilter, setMinRiskFilter] = createSignal(0);
  const [sortField, setSortField] = createSignal<SortField>('riskScore');
  const [sortDir, setSortDir] = createSignal<SortDirection>('desc');
  const [checkedIds, setCheckedIds] = createSignal<readonly string[]>([]);

  const tabCounts = createMemo(() => computeTabCounts(props.rows));
  const availableCountries = createMemo(() => Array.from(new Set(props.rows.map((rv) => rv.data.country))).sort());
  const filteredRows = createMemo(() =>
    filterAndSortRows(props.rows, activeTab(), searchQuery(), countryFilter(), minRiskFilter(), sortField(), sortDir()),
  );
  const checkedSet = createMemo(() => new Set(checkedIds()));
  const allVisibleChecked = createMemo(() => {
    const visible = filteredRows();
    const set = checkedSet();
    return visible.length > 0 && visible.every((rv) => set.has(String(rv.id)));
  });

  const toggleSort = (field: SortField): void => {
    setSortDir(nextSortDirection(sortField(), sortDir(), field));
    setSortField(field);
  };
  const sortIndicator = (field: SortField): string => (sortField() === field ? (sortDir() === 'asc' ? '↑' : '↓') : '');
  const toggleRowCheck = (id: string): void => {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };
  const toggleAllVisible = (): void => {
    const visibleIds = filteredRows().map((rv) => String(rv.id));
    if (allVisibleChecked()) {
      const removeSet = new Set(visibleIds);
      setCheckedIds((prev) => prev.filter((id) => !removeSet.has(id)));
      return;
    }
    setCheckedIds(Array.from(new Set([...checkedIds(), ...visibleIds])));
  };
  const resetFilters = (): void => {
    setSearchQuery('');
    setCountryFilter('ALL');
    setMinRiskFilter(0);
    setActiveTab('all');
  };
  const applyBulk = async (status: OrderStatusKind): Promise<void> => {
    const ids = checkedIds();
    if (ids.length === 0) return;
    setCheckedIds([]);
    await props.onBulkDecision(ids, status);
  };

  return (
    <section class="cf-grid-shell" aria-label="Orders">
      <div class="cf-tabs-bar">
        <div class="cf-status-tabs" role="tablist" aria-label="Order status filter">
          <For each={TAB_ITEMS} keyed={(t) => t.id}>
            {(tab) => (
              <button
                type="button"
                role="tab"
                class={activeTab() === tab().id ? 'cf-status-tab cf-status-tab-active' : 'cf-status-tab'}
                aria-selected={activeTab() === tab().id ? 'true' : 'false'}
                onClick={() => setActiveTab(tab().id)}
              >
                <span>{tab().label}</span>
                <span class="cf-tab-count">{tabCounts()[tab().id]}</span>
              </button>
            )}
          </For>
        </div>
      </div>

      <div class="cf-grid-toolbar">
        <input
          type="search"
          class="cf-input cf-search"
          placeholder="Search orders, customers, merchants, notes…"
          aria-label="Search orders"
          value={searchQuery()}
          onInput={(e) => setSearchQuery(e.currentTarget.value)}
        />
        <div class="cf-control-group">
          <select
            class="cf-select"
            aria-label="Filter by country"
            value={countryFilter()}
            onChange={(e) => setCountryFilter(e.currentTarget.value)}
          >
            <option value="ALL">All countries</option>
            <For each={availableCountries()} keyed={(c) => c}>
              {(c) => <option value={c()}>{c()}</option>}
            </For>
          </select>

          <select
            class="cf-select"
            aria-label="Filter by risk"
            value={String(minRiskFilter())}
            onChange={(e) => setMinRiskFilter(Number(e.currentTarget.value))}
          >
            <For each={RISK_FILTER_OPTIONS} keyed={(o) => o.value}>
              {(opt) => <option value={opt().value}>{opt().label}</option>}
            </For>
          </select>
        </div>
      </div>

      <Show when={checkedIds().length > 0}>
        <div class="cf-bulk-bar" role="region" aria-label="Bulk actions">
          <strong>{checkedIds().length} order{checkedIds().length === 1 ? '' : 's'} selected</strong>
          <div class="cf-control-group">
            <button type="button" class="cf-btn cf-btn-sm cf-btn-ok" onClick={() => void applyBulk('approved')}>
              Approve selected
            </button>
            <button type="button" class="cf-btn cf-btn-sm cf-btn-danger" onClick={() => void applyBulk('blocked')}>
              Block selected
            </button>
            <button type="button" class="cf-btn cf-btn-sm cf-btn-ghost" onClick={() => setCheckedIds([])}>
              Clear
            </button>
          </div>
        </div>
      </Show>

      <Show when={props.dirtyCount > 0}>
        <div class="cf-unsaved-bar" role="region" aria-label="Unsaved edits">
          <strong>{props.dirtyCount} unsaved change{props.dirtyCount === 1 ? '' : 's'}</strong>
          <div class="cf-control-group">
            <button type="button" class="cf-btn cf-btn-sm" disabled={props.undoState === HistoryAvailability.Unavailable} onClick={props.onUndo}>
              Undo
            </button>
            <button type="button" class="cf-btn cf-btn-sm" disabled={props.redoState === HistoryAvailability.Unavailable} onClick={props.onRedo}>
              Redo
            </button>
            <button type="button" class="cf-btn cf-btn-sm cf-btn-ghost" onClick={props.onDiscard}>
              Discard
            </button>
            <button type="button" class="cf-btn cf-btn-sm cf-btn-primary" disabled={props.commitPhase === RequestPhase.Busy} onClick={props.onCommit}>
              {props.commitPhase === RequestPhase.Busy ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </div>
      </Show>

      <Show
        when={filteredRows().length > 0}
        fallback={
          <div class="cf-empty">
            <strong>No orders found</strong>
            <span>Try clearing your search or filters, or create a new order.</span>
            <div class="cf-control-group">
              <Show when={searchQuery() || countryFilter() !== 'ALL' || minRiskFilter() > 0}>
                <button type="button" class="cf-btn cf-btn-sm" onClick={resetFilters}>
                  Reset filters
                </button>
              </Show>
              <button type="button" class="cf-btn cf-btn-sm cf-btn-primary" onClick={props.onOpenNewOrder}>
                + New Order
              </button>
            </div>
          </div>
        }
      >
        <div class="cf-grid-scroll">
          <div class="cf-table-wrap">
            <table class="cf-table">
              <thead>
                <tr>
                  <th style={{ width: '40px' }}>
                    <input type="checkbox" aria-label="Select all visible orders" checked={allVisibleChecked()} onChange={toggleAllVisible} />
                  </th>
                  <th><button type="button" class="cf-sort-btn" onClick={() => toggleSort('id')}>Order {sortIndicator('id')}</button></th>
                  <th><button type="button" class="cf-sort-btn" onClick={() => toggleSort('customerName')}>Customer {sortIndicator('customerName')}</button></th>
                  <th><button type="button" class="cf-sort-btn" onClick={() => toggleSort('amountUsd')}>Amount {sortIndicator('amountUsd')}</button></th>
                  <th><button type="button" class="cf-sort-btn" onClick={() => toggleSort('riskScore')}>Risk {sortIndicator('riskScore')}</button></th>
                  <th><button type="button" class="cf-sort-btn" onClick={() => toggleSort('status')}>Status {sortIndicator('status')}</button></th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                <For each={filteredRows()} keyed={(rv) => String(rv.id)}>
                  {(rowView) => {
                    const rowId = () => String(rowView().id);
                    const [statusDraft, setStatusDraft] = createSignal<OrderStatusKind | null>(null);
                    let statusSeq = 0;

                    return (
                      <tr
                        class={props.selectedOrderId === rowId() ? 'cf-row-selected' : rowView().isDirty ? 'cf-row-dirty' : ''}
                        onClick={() => props.onSelectOrder(rowId())}
                      >
                        <td onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            aria-label={`Select order ${rowView().data.id}`}
                            checked={checkedSet().has(rowId())}
                            onChange={() => toggleRowCheck(rowId())}
                          />
                        </td>
                        <td>
                          <div class="cf-cell-primary cf-mono">{rowView().data.id}</div>
                          <div class="cf-cell-sub">{formatMerchantName(rowView().data.merchantId)}</div>
                        </td>
                        <td>
                          <div class="cf-cell-primary">{rowView().data.customerName}</div>
                          <div class="cf-cell-sub">{rowView().data.country}</div>
                        </td>
                        <td class="cf-cell-primary cf-mono">{formatExactUsd(rowView().data.amountUsd)}</td>
                        <td>
                          <div class="cf-risk-cell">
                            <span class="cf-risk-bar" aria-hidden="true">
                              <span
                                class="cf-risk-fill"
                                style={{
                                  width: `${String(Math.round(rowView().data.riskScore * 100))}%`,
                                  background: riskColor(rowView().data.riskScore),
                                }}
                              />
                            </span>
                            <span class="cf-mono" style={{ color: riskColor(rowView().data.riskScore), 'font-weight': '600' }}>
                              {riskLabel(rowView().data.riskScore)}
                            </span>
                          </div>
                        </td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <select
                            class="cf-select"
                            aria-label={`Status for ${rowView().data.id}`}
                            value={statusDraft() ?? rowView().data.status}
                            onChange={(e) => {
                              const next = e.currentTarget.value as OrderStatusKind;
                              const seq = ++statusSeq;
                              setStatusDraft(next);
                              Promise.resolve(props.onEditStatus(rowId(), next)).finally(() => {
                                if (seq === statusSeq) setStatusDraft(null);
                              });
                            }}
                          >
                            <For each={EDITABLE_STATUS_OPTIONS} keyed={(s) => s}>
                              {(s) => <option value={s()}>{STATUS_LABELS[s()]}</option>}
                            </For>
                          </select>
                        </td>
                        <td class="cf-truncate cf-cell-sub">{rowView().data.note || '—'}</td>
                      </tr>
                    );
                  }}
                </For>
              </tbody>
            </table>
          </div>

          <div class="cf-cards">
            <For each={filteredRows()} keyed={(rv) => String(rv.id)}>
              {(rowView) => (
                <article
                  class={rowView().isDirty ? 'cf-card cf-row-dirty' : 'cf-card'}
                  onClick={() => props.onSelectOrder(String(rowView().id))}
                >
                  <div class="cf-card-top">
                    <div>
                      <div class="cf-cell-primary cf-mono">{rowView().data.id}</div>
                      <div class="cf-cell-sub">{rowView().data.customerName} · {rowView().data.country}</div>
                    </div>
                    <span class="cf-cell-primary cf-mono">{formatExactUsd(rowView().data.amountUsd)}</span>
                  </div>
                  <div class="cf-card-bottom">
                    <span class={statusPillClass(rowView().data.status)}>{STATUS_LABELS[rowView().data.status]}</span>
                    <span class="cf-mono" style={{ color: riskColor(rowView().data.riskScore), 'font-weight': '600' }}>
                      {riskLabel(rowView().data.riskScore)}
                    </span>
                  </div>
                </article>
              )}
            </For>
          </div>
        </div>
      </Show>
    </section>
  );
}
