import { createMemo, createSignal, Errored, onCleanup, onSettled, Show } from 'solid-js';
import type { BatchCommitReport, RowError, ValidatedClipboardImport } from '@nodelinq/grid';
import {
  HistoryAvailability,
  OutcomeStatus,
  RequestPhase,
  type OrderStatusKind,
  type OutcomeStatusKind,
  type RequestPhaseKind,
  type TriageDecisionKind,
} from '../../shared/config.ts';
import type {
  ClearedOrderRecord,
  DecisionPatchRequest,
  RawOrderInput,
  TriageRow,
} from '../../shared/contracts.ts';
import {
  commitDecisionsApi,
  connectClearFlowStream,
  fetchOrdersApi,
  ingestOrdersApi,
} from './api/clearflow-client.ts';
import { ConflictBanner } from './components/ConflictBanner.tsx';
import { NewOrderModal } from './components/NewOrderModal.tsx';
import { OrderDetailDrawer } from './components/OrderDetailDrawer.tsx';
import { PasteImportModal } from './components/PasteImportModal.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { TelemetryHeader, type AppViewKind } from './components/TelemetryHeader.tsx';
import { TriageGrid } from './components/TriageGrid.tsx';
import { createTriageEngine, parseAndValidateClipboard, toTriageRow } from './grid/triage-engine.ts';
import { defaultDecisionForStatus, formatWholeUsd } from './lib/presentation.ts';

function mergeRecordLists(
  prev: readonly ClearedOrderRecord[],
  incoming: readonly ClearedOrderRecord[],
): readonly ClearedOrderRecord[] {
  if (prev.length === 0) return incoming;
  const byId = new Map(prev.map((r) => [r.id, r]));
  for (const rec of incoming) {
    const existing = byId.get(rec.id);
    if (!existing || rec.version >= existing.version) byId.set(rec.id, rec);
  }
  return Array.from(byId.values());
}

function computeOverviewStats(list: readonly ClearedOrderRecord[]) {
  let needsReview = 0;
  let volumeAtRiskCents = 0;
  let approved = 0;
  let blocked = 0;
  for (const r of list) {
    if (r.status === 'pending' || r.status === 'review' || r.status === 'flagged') {
      needsReview++;
      volumeAtRiskCents += r.usdCents;
    } else if (r.status === 'approved' || r.status === 'settled') {
      approved++;
    } else if (r.status === 'blocked') {
      blocked++;
    }
  }
  const total = Math.max(1, list.length);
  return { needsReview, volumeAtRiskCents, approved, approvedPct: Math.round((approved / total) * 100), blocked };
}

function buildPatchesFromOverlay(
  records: readonly ClearedOrderRecord[],
  deltas: ReadonlyMap<string | number, { readonly cells: ReadonlyMap<string, { readonly after: unknown }> }>,
): DecisionPatchRequest[] {
  const baseById = new Map(records.map((r) => [r.id, r]));
  const patches: DecisionPatchRequest[] = [];
  for (const [id, delta] of deltas.entries()) {
    const base = baseById.get(String(id));
    if (!base) continue;
    const statusCell = delta.cells.get('status')?.after;
    const decisionCell = delta.cells.get('decision')?.after;
    const noteCell = delta.cells.get('note')?.after;
    patches.push({
      id: String(id),
      expectedVersion: base.version,
      ...(statusCell !== undefined ? { status: statusCell as OrderStatusKind } : {}),
      ...(decisionCell !== undefined ? { decision: decisionCell as TriageDecisionKind } : {}),
      ...(noteCell !== undefined ? { note: String(noteCell) } : {}),
    });
  }
  return patches;
}

function isFormTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return el !== null && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
}

export function App() {
  const [activeView, setActiveView] = createSignal<AppViewKind>('orders');
  const [serverRecords, setServerRecords] = createSignal<readonly ClearedOrderRecord[]>([]);
  const [streamStatus, setStreamStatus] = createSignal<'connected' | 'reconnecting'>('reconnecting');
  const [loading, setLoading] = createSignal(true);
  const [errorMsg, setErrorMsg] = createSignal<string | null>(null);
  const [toastMsg, setToastMsg] = createSignal<string | null>(null);
  const [commitPhase, setCommitPhase] = createSignal<RequestPhaseKind>(RequestPhase.Idle);
  const [createOrderPhase, setCreateOrderPhase] = createSignal<RequestPhaseKind>(RequestPhase.Idle);
  const [gridRevision, setGridRevision] = createSignal(0);
  const [selectedOrderId, setSelectedOrderId] = createSignal<string | null>(null);
  const [newOrderOpen, setNewOrderOpen] = createSignal(false);
  const [importOpen, setImportOpen] = createSignal(false);
  const [pastePreview, setPastePreview] = createSignal<ValidatedClipboardImport<TriageRow> | null>(null);
  const [conflictInfo, setConflictInfo] = createSignal<{
    readonly conflictedCount: number;
    readonly savedCount: number;
    readonly serverRecords: readonly ClearedOrderRecord[];
  } | null>(null);

  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  const showToast = (message: string): void => {
    setToastMsg(message);
    if (toastTimer !== undefined) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => setToastMsg(null), 3500);
  };

  const baseTriageRows = createMemo(() => serverRecords().map(toTriageRow));
  const engineHandle = createTriageEngine(baseTriageRows);
  const bump = (): void => {
    setGridRevision((v) => v + 1);
  };

  let pendingWrite: Promise<void> = Promise.resolve();
  const serializeWrite = (task: () => Promise<void>): Promise<void> => {
    const next = pendingWrite.then(task, task);
    pendingWrite = next.catch(() => undefined);
    return next;
  };
  const runAfterWrites = (fn: () => void): void => {
    void pendingWrite.then(() => {
      fn();
      bump();
    });
  };

  const refreshAllOrders = async (signal?: AbortSignal): Promise<void> => {
    try {
      const rows = await fetchOrdersApi(200, signal);
      if (signal?.aborted) return;
      setServerRecords(rows);
      setErrorMsg(null);
      bump();
    } catch (err) {
      if (!signal?.aborted) setErrorMsg(err instanceof Error ? err.message : 'Unable to load orders.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  const unsubscribeGrid = engineHandle.container.engine.subscribe(bump);
  onCleanup(() => {
    unsubscribeGrid();
    engineHandle.container.dispose();
    if (toastTimer !== undefined) clearTimeout(toastTimer);
  });

  const handlePasteData = async (text: string, html?: string): Promise<void> => {
    try {
      setPastePreview(await parseAndValidateClipboard(text, html));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not read CSV data.');
    }
  };

  onSettled(() => {
    const controller = new AbortController();
    void refreshAllOrders(controller.signal);
    const closeStream = connectClearFlowStream(
      (envelope) => {
        if (!envelope.rows || envelope.rows.length === 0) return;
        setServerRecords((prev) => mergeRecordLists(prev, envelope.rows!));
        setLoading(false);
        bump();
      },
      (status) => setStreamStatus(status),
    );
    const onWindowPaste = (e: ClipboardEvent): void => {
      if (isFormTarget(e.target) || activeView() !== 'orders' || newOrderOpen()) return;
      const text = e.clipboardData?.getData('text/plain') ?? '';
      const html = e.clipboardData?.getData('text/html') ?? '';
      if (text.trim().length === 0 && html.trim().length === 0) return;
      e.preventDefault();
      setImportOpen(true);
      void handlePasteData(text, html || undefined);
    };
    window.addEventListener('paste', onWindowPaste);
    return () => {
      controller.abort();
      closeStream();
      window.removeEventListener('paste', onWindowPaste);
    };
  });

  const mergedRows = createMemo(() => (gridRevision(), engineHandle.rawOverlay.mergeWithBase(baseTriageRows(), (r) => r.rank)));
  const dirtyCount = createMemo(() => {
    gridRevision();
    const s = engineHandle.rawOverlay.getSummary();
    return s.created + s.updated + s.deleted;
  });
  const undoState = createMemo(() => (gridRevision(), engineHandle.rawOverlay.canUndo() ? HistoryAvailability.Available : HistoryAvailability.Unavailable));
  const redoState = createMemo(() => (gridRevision(), engineHandle.rawOverlay.canRedo() ? HistoryAvailability.Available : HistoryAvailability.Unavailable));
  const selectedOrder = createMemo(() => serverRecords().find((r) => r.id === selectedOrderId()) ?? null);
  const overviewStats = createMemo(() => computeOverviewStats(serverRecords()));

  const submitPatches = async (patches: readonly DecisionPatchRequest[], toastLabel: string): Promise<OutcomeStatusKind> => {
    if (patches.length === 0) return OutcomeStatus.Failed;
    setCommitPhase(RequestPhase.Busy);
    setErrorMsg(null);
    try {
      const response = await commitDecisionsApi(patches);
      const updated = response.results.filter((r) => r.kind === 'ok').map((r) => r.record);
      const failedMap = new Map<string, RowError>(response.failed.map((f) => [f.rowId, { rowId: f.rowId, message: f.message }]));
      const conflictRows = response.failed.flatMap((f) => (f.serverRecord ? [f.serverRecord] : []));
      if (updated.length > 0) setServerRecords((prev) => mergeRecordLists(prev, updated));

      const report: BatchCommitReport = { succeededIds: response.succeededIds, failed: failedMap };
      engineHandle.applyServerCommitReport(report);
      if (response.status === 207) {
        setConflictInfo({ conflictedCount: response.failed.length, savedCount: response.succeededIds.length, serverRecords: conflictRows });
      } else {
        setConflictInfo(null);
        showToast(toastLabel);
      }
      bump();
      return response.failed.length === 0 ? OutcomeStatus.Ok : OutcomeStatus.Failed;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save changes.');
      return OutcomeStatus.Failed;
    } finally {
      setCommitPhase(RequestPhase.Idle);
    }
  };

  const handleEditStatus = (rowId: string, status: OrderStatusKind): Promise<void> =>
    serializeWrite(async () => {
      try {
        await engineHandle.container.engine.enqueueWrite([
          { kind: 'cell', rowId, columnId: 'status', nextValue: status },
          { kind: 'cell', rowId, columnId: 'decision', nextValue: defaultDecisionForStatus(status) },
        ]);
        bump();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Invalid status change.');
      }
    });

  const handleBulkDecision = async (rowIds: readonly string[], status: OrderStatusKind): Promise<void> => {
    const byId = new Map(serverRecords().map((r) => [r.id, r]));
    const decision = defaultDecisionForStatus(status);
    const patches = rowIds.flatMap((id) => {
      const base = byId.get(id);
      return base ? [{ id: base.id, expectedVersion: base.version, status, decision }] : [];
    });
    const verb = status === 'approved' ? 'approved' : 'blocked';
    await submitPatches(patches, `${String(patches.length)} order(s) ${verb}.`);
  };

  const handleSaveDetail = async (patch: {
    readonly id: string;
    readonly status: OrderStatusKind;
    readonly decision: TriageDecisionKind;
    readonly note: string;
  }): Promise<void> => {
    const base = serverRecords().find((r) => r.id === patch.id);
    if (!base) return;
    const outcome = await submitPatches([{ ...patch, expectedVersion: base.version }], `Saved changes for ${patch.id}.`);
    if (outcome === OutcomeStatus.Ok) setSelectedOrderId(null);
  };

  const handleCommit = async (): Promise<void> => {
    await pendingWrite;
    const patches = buildPatchesFromOverlay(serverRecords(), engineHandle.rawOverlay.getAllDeltas());
    await submitPatches(patches, `Saved ${String(patches.length)} order update(s).`);
  };

  const confirmPasteImport = (): Promise<void> =>
    serializeWrite(async () => {
      const preview = pastePreview();
      setPastePreview(null);
      setImportOpen(false);
      if (!preview) return;
      const intents = preview.rows.flatMap((row) => [
        { kind: 'cell' as const, rowId: row.id, columnId: 'status', nextValue: row.status },
        { kind: 'cell' as const, rowId: row.id, columnId: 'decision', nextValue: row.decision },
        { kind: 'cell' as const, rowId: row.id, columnId: 'note', nextValue: row.note },
      ]);
      try {
        await engineHandle.container.engine.enqueueWrite(intents);
        bump();
        showToast(`Staged updates for ${String(preview.rows.length)} order(s). Click Save Changes to apply.`);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not stage imported rows.');
      }
    });

  const handleCreateOrder = async (order: RawOrderInput): Promise<void> => {
    setCreateOrderPhase(RequestPhase.Busy);
    try {
      await ingestOrdersApi([order]);
      setNewOrderOpen(false);
      showToast(`Order ${order.id} submitted.`);
      setTimeout(() => void refreshAllOrders(), 450);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create order.');
    } finally {
      setCreateOrderPhase(RequestPhase.Idle);
    }
  };

  return (
    <Errored
      fallback={(err, reset) => (
        <div class="cf-shell">
          <div class="cf-error-box" role="alert">
            <strong>Something went wrong.</strong>
            <span class="cf-cell-sub">{err() instanceof Error ? (err() as Error).message : String(err())}</span>
            <button type="button" class="cf-btn cf-btn-primary" onClick={reset}>Reload view</button>
          </div>
        </div>
      )}
    >
      <div class="cf-shell">
        <TelemetryHeader
          activeView={activeView()}
          streamStatus={streamStatus()}
          onChangeView={setActiveView}
          onOpenNewOrder={() => setNewOrderOpen(true)}
          onOpenImportCsv={() => {
            setPastePreview(null);
            setImportOpen(true);
          }}
        />

        <main class="cf-main">
          <Show when={errorMsg()}>
            <div class="cf-banner" role="alert">
              <span>{errorMsg()}</span>
              <button type="button" class="cf-btn cf-btn-sm" onClick={() => setErrorMsg(null)}>Dismiss</button>
            </div>
          </Show>

          <Show when={conflictInfo()}>
            {(info) => (
              <ConflictBanner
                conflictedCount={info().conflictedCount}
                savedCount={info().savedCount}
                onReloadLatest={() => {
                  setServerRecords((prev) => mergeRecordLists(prev, info().serverRecords));
                  setConflictInfo(null);
                  bump();
                }}
                onDismiss={() => setConflictInfo(null)}
              />
            )}
          </Show>

          <Show when={activeView() === 'orders'} fallback={<ReportsView orders={serverRecords()} />}>
            <div class="cf-summary-grid">
              <div class="cf-stat-card">
                <span class="cf-stat-label">Needs Review</span>
                <span class="cf-stat-value">{overviewStats().needsReview}</span>
                <span class="cf-stat-sub">Awaiting decision</span>
              </div>
              <div class="cf-stat-card">
                <span class="cf-stat-label">Volume at Risk</span>
                <span class="cf-stat-value">{formatWholeUsd(overviewStats().volumeAtRiskCents)}</span>
                <span class="cf-stat-sub">In open review queue</span>
              </div>
              <div class="cf-stat-card">
                <span class="cf-stat-label">Approved</span>
                <span class="cf-stat-value">{overviewStats().approved}</span>
                <span class="cf-stat-sub">{overviewStats().approvedPct}% of all orders</span>
              </div>
              <div class="cf-stat-card">
                <span class="cf-stat-label">Blocked</span>
                <span class="cf-stat-value">{overviewStats().blocked}</span>
                <span class="cf-stat-sub">Stopped from settlement</span>
              </div>
            </div>

            <Show
              when={!loading()}
              fallback={
                <div class="cf-grid-shell" aria-busy="true">
                  <div class="cf-skeleton" /><div class="cf-skeleton" /><div class="cf-skeleton" /><div class="cf-skeleton" />
                </div>
              }
            >
              <TriageGrid
                rows={mergedRows()}
                dirtyCount={dirtyCount()}
                undoState={undoState()}
                redoState={redoState()}
                commitPhase={commitPhase()}
                selectedOrderId={selectedOrderId()}
                onSelectOrder={(id) => setSelectedOrderId(id)}
                onEditStatus={(id, status) => handleEditStatus(id, status)}
                onBulkDecision={(ids, status) => handleBulkDecision(ids, status)}
                onOpenNewOrder={() => setNewOrderOpen(true)}
                onUndo={() => runAfterWrites(() => engineHandle.rawOverlay.undo())}
                onRedo={() => runAfterWrites(() => engineHandle.rawOverlay.redo())}
                onDiscard={() => runAfterWrites(() => engineHandle.rawOverlay.discardAll())}
                onCommit={() => void handleCommit()}
              />
            </Show>
          </Show>
        </main>

        <footer class="cf-footer">
          <span>ClearFlow</span>
          <span>{serverRecords().length} order{serverRecords().length === 1 ? '' : 's'}</span>
        </footer>

        <Show when={selectedOrder()}>
          {(order) => (
            <OrderDetailDrawer
              order={order()}
              savePhase={commitPhase()}
              onSave={(patch) => handleSaveDetail(patch)}
              onClose={() => setSelectedOrderId(null)}
            />
          )}
        </Show>

        <Show when={newOrderOpen()}>
          <NewOrderModal
            submissionPhase={createOrderPhase()}
            onSubmit={(order) => handleCreateOrder(order)}
            onClose={() => setNewOrderOpen(false)}
          />
        </Show>

        <Show when={importOpen()}>
          <PasteImportModal
            payload={pastePreview()}
            sampleRowId={serverRecords()[0]?.id ?? 'ORD-000001'}
            onParse={(text, html) => handlePasteData(text, html)}
            onConfirm={() => void confirmPasteImport()}
            onCancel={() => {
              setPastePreview(null);
              setImportOpen(false);
            }}
          />
        </Show>

        <Show when={toastMsg()}>
          {(msg) => <div class="cf-toast" role="status" aria-live="polite">{msg()}</div>}
        </Show>
      </div>
    </Errored>
  );
}
