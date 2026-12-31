import {
  action,
  createContext,
  createEffect,
  createMemo,
  createOptimistic,
  createProjection,
  createSignal,
  For,
  onSettled,
  Show,
  useContext,
  type Element as SolidElement,
} from 'solid-js';
import {
  createGridContainer,
  generateKeyBetween,
  type ColumnDef,
  type DeepReadonly,
  type FrozenGridSnapshot,
  type GridDIContainer,
  type GridRowView,
  type RowId,
  type SealedGridEngine,
  type StandardSchemaV1,
} from '@nodelinq/grid';
import { HoverPreview, useHoverPreviewController } from './HoverPreview.tsx';
import { PastePreviewDialog } from './PastePreviewDialog.tsx';
import { createGridDndController } from './use-grid-dnd.ts';
import { createSolid2Virtualizer } from './solid2-virtualizer.ts';
import './grid.css';

export type SelectTriggerMode = 'instant' | 'auto-open' | 'manual';

export interface GridColumn<TRow extends object> extends ColumnDef<TRow> {
  readonly options?: readonly string[];
  readonly format?: (value: unknown) => string;
  readonly selectTrigger?: SelectTriggerMode;
}

export type RowOrigin = 'ghost' | 'real';
export type RowSyncState = 'clean' | 'created' | 'dirty' | 'deleted' | 'pending';
export type ErrorSimulationMode = 'normal' | 'partial-207';

export interface GridRowItem<TRow extends object> {
  readonly key: string;
  readonly id: RowId;
  readonly rank: string;
  readonly origin: RowOrigin;
  readonly data: DeepReadonly<TRow>;
  readonly syncState: RowSyncState;
  readonly errorMessage: string | null;
}

export interface DataGridProps<TRow extends object> {
  readonly title?: string;
  readonly columns: readonly GridColumn<TRow>[];
  readonly engine: SealedGridEngine<TRow>;
  readonly nextId: () => number;
  readonly schema?: StandardSchemaV1<TRow>;
  readonly selectTrigger?: SelectTriggerMode;
  readonly renderPreview?: (row: TRow) => SolidElement;
  readonly errorSimulationMode?: () => ErrorSimulationMode;
  readonly onErrorSimulationModeChange?: (mode: ErrorSimulationMode) => void;
}

const GridDIContext = createContext<GridDIContainer<object> | null>(null);

/** Access the scoped `@nodelinq/grid` DI container from child components. */
export function useGridContainer<TRow extends object>(): GridDIContainer<TRow> {
  const ctx = useContext(GridDIContext);
  if (ctx === null) {
    throw new Error('useGridContainer() must be called inside <DataGrid>.');
  }
  return ctx as unknown as GridDIContainer<TRow>;
}

const GHOST_KEY = '__ghost__';

function createGhostDraft<TRow extends object>(columns: readonly GridColumn<TRow>[]): Record<string, unknown> {
  const out: Record<string, unknown> = { id: 'ghost' };
  for (const col of columns) {
    if (col.id === 'id') continue;
    out[col.id] = col.options !== undefined && col.options.length > 0 ? col.options[0]! : '';
  }
  return out;
}

function readCellRaw(row: object, columnId: string): unknown {
  return (row as Record<string, unknown>)[columnId];
}

function resolveCellOptions(baseOptions: readonly string[], currentVal: string): readonly string[] {
  if (currentVal.length === 0 || baseOptions.includes(currentVal)) {
    return baseOptions;
  }
  return [currentVal, ...baseOptions];
}

function formatDisplayCell<TRow extends object>(col: GridColumn<TRow>, value: unknown): string {
  if (col.format) return col.format(value);
  if (value === null || value === undefined) return '';
  return String(value);
}

/**
 * Adaptive Data Grid built on `@nodelinq/grid` + Solid 2.0:
 * - Container Query layout (Table >= 640px <-> Subgrid Cards < 640px)
 * - Scoped DI container + `createProjection` display-only rendering
 * - Buttonless inline CRUD, Ghost row creation, Tombstone delete + Restore
 * - Fractional-indexed HTML5 DnD + WCAG 2.5.7 keyboard reordering
 * - Debounced `popover="hint"` Hover Preview + Smart `Ctrl+V` Clipboard Import
 */
export function DataGrid<TRow extends object>(props: DataGridProps<TRow>) {
  const container = createGridContainer(props.engine);
  onSettled(() => () => container.dispose());

  let viewportRef: HTMLDivElement | undefined;
  const [engineRev, setEngineRev] = createSignal(0);
  const [searchFilter, setSearchFilter] = createSignal('');
  const [sortCol, setSortCol] = createSignal<string | null>(null);
  const [sortDir, setSortDir] = createSignal<'asc' | 'desc'>('asc');
  const [lanes, setLanes] = createSignal(1);

  const [selectedIds, setSelectedIds] = createSignal<readonly RowId[]>([]);
  const [editingCell, setEditingCell] = createSignal<{ readonly rowId: RowId; readonly colId: string } | null>(null);
  const [editDraft, setEditDraft] = createSignal('');
  const [ghostDraft, setGhostDraft] = createSignal<Record<string, unknown>>(createGhostDraft(props.columns));
  const [announcement, setAnnouncement] = createSignal('');
  const [focusCoord, setFocusCoord] = createSignal<{ readonly rowIdx: number; readonly colIdx: number }>({
    rowIdx: 0,
    colIdx: 1,
  });

  const [pasteOpen, setPasteOpen] = createSignal(false);
  const [pastePayload, setPastePayload] = createSignal<{ readonly text?: string; readonly html?: string } | null>(null);
  const [commitBanner, setCommitBanner] = createSignal<string | null>(null);
  const [commitPhase, guessCommitPhase] = createOptimistic<'idle' | 'committing'>('idle');
  const [selectModeOverride, setSelectModeOverride] = createSignal<SelectTriggerMode | null>(null);

  const effectiveSelectTrigger = (col: GridColumn<TRow>): SelectTriggerMode =>
    selectModeOverride() ?? col.selectTrigger ?? props.selectTrigger ?? 'instant';

  const hover = useHoverPreviewController<TRow>();

  onSettled(() => {
    const unsub = props.engine.subscribe(() => setEngineRev((v) => v + 1));

    const updateLanes = () => {
      if (!viewportRef) return;
      const w = viewportRef.clientWidth;
      setLanes(w < 640 ? (w >= 540 ? 2 : 1) : 1);
    };
    updateLanes();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(updateLanes) : null;
    if (ro && viewportRef) ro.observe(viewportRef);

    const onKeyDown = (ev: KeyboardEvent) => {
      if (
        (ev.ctrlKey || ev.metaKey) &&
        ev.key.toLowerCase() === 'z' &&
        !(
          ev.target instanceof HTMLInputElement ||
          ev.target instanceof HTMLTextAreaElement ||
          ev.target instanceof HTMLSelectElement
        )
      ) {
        ev.preventDefault();
        const changed = ev.shiftKey ? props.engine.overlay.redo() : props.engine.overlay.undo();
        if (changed) {
          props.engine.notify();
          setAnnouncement(ev.shiftKey ? 'Redid last change.' : 'Undid last change.');
        }
      }
    };

    const onPaste = (ev: ClipboardEvent) => {
      const target = ev.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        return;
      }
      const root = viewportRef?.closest('.dg-shell');
      if (!root) return;
      const text = ev.clipboardData?.getData('text/plain') ?? '';
      const html = ev.clipboardData?.getData('text/html') ?? '';
      if (!text && !html) return;
      ev.preventDefault();
      setPastePayload({ text, html });
      setPasteOpen(true);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      unsub();
      ro?.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  });

  const projected = createProjection<{
    rows: GridRowItem<TRow>[];
    totalBaseCount: number;
    createdCount: number;
    updatedCount: number;
    deletedCount: number;
  }>(
    (draft) => {
      void engineRev();
      const snap: FrozenGridSnapshot<TRow> = props.engine.executeRead();
      const q = searchFilter().trim().toLowerCase();
      const sCol = sortCol();
      const dir = sortDir();

      const filtered: DeepReadonly<GridRowView<TRow>>[] = [];
      for (let i = 0; i < snap.rows.length; i++) {
        const rv = snap.rows[i]!;
        if (q.length > 0) {
          let hit = false;
          for (const col of props.columns) {
            const raw = readCellRaw(rv.data, col.id);
            if (raw !== null && raw !== undefined && String(raw).toLowerCase().includes(q)) {
              hit = true;
              break;
            }
          }
          if (!hit) continue;
        }
        filtered.push(rv);
      }

      if (sCol !== null) {
        filtered.sort((a, b) => {
          const av = readCellRaw(a.data, sCol);
          const bv = readCellRaw(b.data, sCol);
          let cmp = 0;
          if (typeof av === 'number' && typeof bv === 'number') {
            cmp = av - bv;
          } else {
            cmp = String(av ?? '').localeCompare(String(bv ?? ''));
          }
          return dir === 'asc' ? cmp : -cmp;
        });
      }

      const items: GridRowItem<TRow>[] = [
        {
          key: GHOST_KEY,
          id: GHOST_KEY,
          rank: '',
          origin: 'ghost',
          data: ghostDraft() as unknown as DeepReadonly<TRow>,
          syncState: 'clean',
          errorMessage: null,
        },
      ];

      for (const rv of filtered) {
        const syncState: RowSyncState = rv.isStagedDeleted
          ? 'deleted'
          : rv.isStagedNew
            ? 'created'
            : rv.isPending
              ? 'pending'
              : rv.isDirty
                ? 'dirty'
                : 'clean';
        items.push({
          key: `row:${String(rv.id)}`,
          id: rv.id,
          rank: rv.rank,
          origin: 'real',
          data: rv.data,
          syncState,
          errorMessage: rv.validationError ?? null,
        });
      }

      draft.rows = items;
      draft.totalBaseCount = snap.totalCount;
      draft.createdCount = snap.dirtySummary.created;
      draft.updatedCount = snap.dirtySummary.updated;
      draft.deletedCount = snap.dirtySummary.deleted;
    },
    { rows: [], totalBaseCount: 0, createdCount: 0, updatedCount: 0, deletedCount: 0 },
    { key: 'key' },
  );

  const dnd = createGridDndController<DeepReadonly<TRow>>({
    rows: () => projected.rows,
    getScrollElement: () => viewportRef ?? null,
    onReorder: (rowId, _prevRank, nextRank) => {
      void props.engine.enqueueWrite([{ kind: 'reorder', rowId, nextRank }]);
    },
    onAnnounce: setAnnouncement,
  });

  const virtualizer = createSolid2Virtualizer<string>({
    getScrollElement: () => viewportRef ?? null,
    count: () => projected.rows.length,
    estimateSize: () => (lanes() > 1 ? 210 : 42),
    lanes,
    overscanPx: 220,
    getItemKey: (idx) => projected.rows[idx]?.key ?? `idx:${String(idx)}`,
    getPinnedIndices: () => {
      const pinned = [0];
      const dragIdx = dnd.activeDragIndex();
      if (dragIdx !== null && dragIdx > 0) pinned.push(dragIdx);
      return pinned;
    },
  });

  const dirtyTotal = createMemo(
    () => projected.createdCount + projected.updatedCount + projected.deletedCount,
  );

  const commitAll = action(function* () {
    guessCommitPhase('committing');
    const result = yield props.engine.commit();
    setCommitBanner(result.announcement);
    setAnnouncement(result.announcement);
    setEngineRev((v) => v + 1);
  });

  const toggleSort = (colId: string) => {
    if (sortCol() === colId) {
      if (sortDir() === 'asc') {
        setSortDir('desc');
      } else {
        setSortCol(null);
        setSortDir('asc');
      }
    } else {
      setSortCol(colId);
      setSortDir('asc');
    }
  };

  const commitGhostCreate = () => {
    const draft = ghostDraft();
    const id = props.nextId();
    const rowObj: Record<string, unknown> = { id, code: `ORD-${String(id)}` };
    let hasMeaningful = false;
    for (const col of props.columns) {
      if (col.id === 'id') continue;
      const raw = draft[col.id];
      const isOptionCol = col.options !== undefined && col.options.length > 0;
      if (isOptionCol) {
        if (raw !== undefined && String(raw) !== '' && raw !== col.options![0]) {
          hasMeaningful = true;
        }
      } else if (raw !== undefined && String(raw).trim() !== '') {
        hasMeaningful = true;
      }
      rowObj[col.id] =
        col.type === 'number'
          ? Number(raw || 0)
          : String(raw || (isOptionCol ? col.options![0]! : ''));
    }
    if (!hasMeaningful) return;
    const firstNonGhost = projected.rows.find((r) => r.origin === 'real');
    const rank = generateKeyBetween(null, firstNonGhost?.rank ?? null, false);
    void props.engine.enqueueWrite([{ kind: 'create', row: rowObj as TRow, rank }]);
    setGhostDraft(createGhostDraft(props.columns));
    setAnnouncement(`Created staged row #${String(id)}.`);
  };

  const beginInlineEdit = (row: GridRowItem<TRow>, col: GridColumn<TRow>) => {
    if (row.origin === 'ghost' || col.editable === false || row.syncState === 'deleted') return;
    if (col.options !== undefined && col.options.length > 0 && effectiveSelectTrigger(col) === 'instant') {
      return;
    }
    const cur = readCellRaw(row.data, col.id);
    setEditingCell({ rowId: row.id, colId: col.id });
    setEditDraft(cur === null || cur === undefined ? '' : String(cur));
  };

  const commitInlineEdit = (row: GridRowItem<TRow>, col: GridColumn<TRow>) => {
    const active = editingCell();
    if (!active || active.rowId !== row.id || active.colId !== col.id) return;
    setEditingCell(null);
    const prev = readCellRaw(row.data, col.id);
    const parsedVal: unknown = col.type === 'number' ? Number(editDraft()) : editDraft();
    if (Object.is(prev, parsedVal)) return;
    void props.engine.enqueueWrite([{ kind: 'cell', rowId: row.id, columnId: col.id, nextValue: parsedVal }]);
  };

  const toggleSelectRow = (rowId: RowId) => {
    setSelectedIds((prev) =>
      prev.includes(rowId) ? prev.filter((x) => x !== rowId) : [...prev, rowId],
    );
  };

  const handleViewportClick = (ev: MouseEvent) => {
    const target = ev.target instanceof HTMLElement ? ev.target : null;
    if (!target) return;
    const actionBtn = target.closest<HTMLElement>('[data-grid-action]');
    if (!actionBtn) return;

    const act = actionBtn.dataset.gridAction;
    const rowEl = actionBtn.closest<HTMLElement>('[data-row-id]');
    const rawId = rowEl?.dataset.rowId;
    if (act === 'create-ghost') {
      commitGhostCreate();
      return;
    }
    if (rawId === undefined) return;
    const row = projected.rows.find((r) => String(r.id) === rawId);
    if (!row || row.origin === 'ghost') return;

    if (act === 'delete') {
      void props.engine.enqueueWrite([{ kind: 'delete', rowId: row.id }]);
    } else if (act === 'restore') {
      void props.engine.enqueueWrite([{ kind: 'restore', rowId: row.id }]);
    } else if (act === 'preview') {
      hover.openOnTap(actionBtn, row.data as TRow);
    }
  };

  const handleCellKeyDown = (rowIdx: number, colIdx: number, row: GridRowItem<TRow>, ev: KeyboardEvent) => {
    if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLSelectElement) {
      return;
    }
    const maxRow = projected.rows.length - 1;
    const maxCol = props.columns.length - 1;
    let nextRow = rowIdx;
    let nextCol = colIdx;

    if (ev.key === 'ArrowDown') nextRow = Math.min(maxRow, rowIdx + 1);
    else if (ev.key === 'ArrowUp') nextRow = Math.max(0, rowIdx - 1);
    else if (ev.key === 'ArrowRight') nextCol = Math.min(maxCol, colIdx + 1);
    else if (ev.key === 'ArrowLeft') nextCol = Math.max(0, colIdx - 1);
    else if (ev.key === 'Enter' && row.origin === 'real') {
      const col = props.columns[colIdx];
      if (col) beginInlineEdit(row, col);
      return;
    } else if (ev.key === 'Delete' && row.origin === 'real') {
      void props.engine.enqueueWrite([{ kind: row.syncState === 'deleted' ? 'restore' : 'delete', rowId: row.id }]);
      return;
    } else {
      return;
    }

    ev.preventDefault();
    setFocusCoord({ rowIdx: nextRow, colIdx: nextCol });
    const cellEl = viewportRef?.querySelector<HTMLElement>(
      `[data-cell-coord="${String(nextRow)}:${String(nextCol)}"]`,
    );
    cellEl?.focus();
  };

  createEffect(
    () => [commitBanner(), projected.rows.length] as const,
    () => {
      virtualizer.updateOptions();
    },
  );

  return (
    <GridDIContext value={container as unknown as GridDIContainer<object>}>
      <section class="dg-shell" aria-label={props.title ?? 'Adaptive Data Grid'}>
        <div class="dg-toolbar">
          <div style={{ display: 'flex', 'flex-wrap': 'wrap', gap: '8px', 'align-items': 'center' }}>
            <input
              type="search"
              class="limit-select"
              style={{ 'min-width': '190px', 'font-family': 'var(--sans)' }}
              placeholder="Filter rows..."
              aria-label="Filter grid rows"
              value={searchFilter()}
              onInput={(e) => setSearchFilter(e.currentTarget.value)}
            />
            <Show when={props.onErrorSimulationModeChange}>
              {(onChangeMode) => (
                <label style={{ display: 'inline-flex', 'align-items': 'center', gap: '6px', 'font-size': '12px' }}>
                  <input
                    type="checkbox"
                    checked={(props.errorSimulationMode?.() ?? 'normal') === 'partial-207'}
                    onChange={(e) => onChangeMode()(e.currentTarget.checked ? 'partial-207' : 'normal')}
                  />
                  Simulate HTTP 207 partial error
                </label>
              )}
            </Show>
            <Show when={props.columns.some((c) => c.options !== undefined && c.options.length > 0)}>
              <label style={{ display: 'inline-flex', 'align-items': 'center', gap: '6px', 'font-size': '12px' }}>
                Select:
                <select
                  class="limit-select"
                  aria-label="Select trigger behavior"
                  value={selectModeOverride() ?? props.selectTrigger ?? 'instant'}
                  onChange={(e) => setSelectModeOverride(e.currentTarget.value as SelectTriggerMode)}
                >
                  <option value="instant">Instant (1-click)</option>
                  <option value="auto-open">Auto-open picker</option>
                  <option value="manual">2-click edit</option>
                </select>
              </label>
            </Show>
            <button
              type="button"
              class="dg-btn"
              title="Open clipboard paste dialog"
              onClick={() => {
                setPastePayload({
                  text: 'customer_name\tproduct_title\tstatus\ttotal_cents\nAlice Morgan\tErgonomic Dock\tpaid\t12990\n=HYPERLINK("bad")\tUSB-C Cable\tprocessing\t2450',
                });
                setPasteOpen(true);
              }}
            >
              Sample Paste (Ctrl+V)
            </button>
          </div>

          <div class="dg-toolbar-meta">
            <span class="dg-badge">{projected.totalBaseCount} rows</span>
            <Show when={dirtyTotal() > 0}>
              <span class="dg-badge dg-badge-warn">
                +{projected.createdCount} / ~{projected.updatedCount} / -{projected.deletedCount} staged
              </span>
            </Show>
          </div>
        </div>

        <Show when={commitBanner()}>
          {(msg) => (
            <div class="dg-staging-bar" role="status">
              <span>{msg()}</span>
              <button type="button" class="dg-mini-action" onClick={() => setCommitBanner(null)}>
                Dismiss
              </button>
            </div>
          )}
        </Show>

        <div
          ref={viewportRef}
          class="dg-viewport"
          role="grid"
          aria-rowcount={projected.rows.length}
          aria-label={props.title ?? 'Orders Grid'}
          onClick={handleViewportClick}
          onDragOver={(e) => dnd.onDragOverViewport(e)}
          onDrop={(e) => dnd.onDropViewport(e)}
        >
          <div class="dg-table-header" role="row">
            <div class="dg-header-cell" role="columnheader">
              <span>#</span>
            </div>
            <For each={props.columns} keyed={(col) => col.id}>
              {(col) => (
                <div
                  role="columnheader"
                  class={`dg-header-cell ${col().priority === 'secondary' ? 'dg-col-secondary' : col().priority === 'tertiary' ? 'dg-col-tertiary' : ''}`}
                >
                  <button type="button" class="dg-sort-btn" onClick={() => toggleSort(col().id)}>
                    <span>{col().label}</span>
                    <Show when={sortCol() === col().id}>
                      <span>{sortDir() === 'asc' ? '↑' : '↓'}</span>
                    </Show>
                  </button>
                </div>
              )}
            </For>
            <div class="dg-header-cell" role="columnheader">
              <span>Actions</span>
            </div>
          </div>

          <div
            class="dg-virtual-canvas"
            style={{
              height: lanes() === 1 ? `${String(Math.max(48, virtualizer.totalSize()))}px` : 'auto',
            }}
          >
            <For each={virtualizer.virtualItems()} keyed={(vi) => String(vi.key)}>
              {(viAccessor) => {
                const row = () => projected.rows[viAccessor().index];
                return (
                  <Show when={row()}>
                    {(rAccessor) => {
                      const r = rAccessor;
                      const rowIdx = () => viAccessor().index;
                      const rowStyle = () =>
                        lanes() === 1
                          ? {
                              transform: `translateY(${String(viAccessor().start)}px)`,
                              height: `${String(viAccessor().size)}px`,
                            }
                          : undefined;

                      return (
                        <div
                          ref={(el) => virtualizer.measureElement(el)}
                          role="row"
                          class="dg-row"
                          style={rowStyle()}
                          data-index={rowIdx()}
                          data-row-id={String(r().id)}
                          data-ghost={r().origin === 'ghost' ? 'true' : 'false'}
                          data-dirty={r().syncState === 'dirty' || r().syncState === 'created' ? 'true' : 'false'}
                          data-deleted={r().syncState === 'deleted' ? 'true' : 'false'}
                          data-error={r().errorMessage !== null ? 'true' : 'false'}
                          data-dragging={dnd.activeDragId() === r().id ? 'true' : 'false'}
                          data-drop-before={dnd.dropTargetId() === r().id && dnd.dropPosition() === 'before' ? 'true' : 'false'}
                          data-drop-after={dnd.dropTargetId() === r().id && dnd.dropPosition() === 'after' ? 'true' : 'false'}
                          aria-selected={selectedIds().includes(r().id) ? 'true' : 'false'}
                        >
                          <div class="dg-cell" role="gridcell">
                            <Show
                              when={r().origin === 'real'}
                              fallback={<span class="dg-badge dg-badge-accent">+</span>}
                            >
                              <div style={{ display: 'flex', 'align-items': 'center', gap: '4px' }}>
                                <input
                                  type="checkbox"
                                  aria-label={`Select row ${String(r().id)}`}
                                  checked={selectedIds().includes(r().id)}
                                  onChange={() => toggleSelectRow(r().id)}
                                />
                                <button
                                  type="button"
                                  class="dg-drag-handle"
                                  draggable="true"
                                  aria-label={`Reorder row ${String(r().id)}. Press Space to grab.`}
                                  aria-pressed={dnd.keyboardGrabbedId() === r().id ? 'true' : 'false'}
                                  onDragStart={(e) => dnd.onDragStart(r().id, e)}
                                  onDragEnd={() => dnd.onDragEnd()}
                                  onKeyDown={(e) => dnd.onHandleKeyDown(r().id, `row ${String(r().id)}`, e)}
                                >
                                  ⋮⋮
                                </button>
                              </div>
                            </Show>
                          </div>

                          <For each={props.columns} keyed={(col) => col.id}>
                            {(col, colIdx) => {
                              const isEditing = () => {
                                const ed = editingCell();
                                return r().origin === 'real' && ed !== null && ed.rowId === r().id && ed.colId === col().id;
                              };
                              const val = () => readCellRaw(r().data, col().id);

                              return (
                                <div
                                  role="gridcell"
                                  class={`dg-cell ${col().type === 'number' ? 'dg-cell-num' : ''} ${col().priority === 'secondary' ? 'dg-col-secondary' : col().priority === 'tertiary' ? 'dg-col-tertiary' : ''}`}
                                  tabindex={focusCoord().rowIdx === rowIdx() && focusCoord().colIdx === colIdx() ? 0 : -1}
                                  data-cell-coord={`${String(rowIdx())}:${String(colIdx())}`}
                                  onKeyDown={(e) => handleCellKeyDown(rowIdx(), colIdx(), r(), e)}
                                  onClick={() => {
                                    setFocusCoord({ rowIdx: rowIdx(), colIdx: colIdx() });
                                    beginInlineEdit(r(), col());
                                  }}
                                  onPointerEnter={(e) => {
                                    if (r().origin === 'real' && colIdx() === 1 && props.renderPreview) {
                                      hover.scheduleOpen(e.currentTarget, r().data as TRow);
                                    }
                                  }}
                                  onPointerLeave={(e) => hover.scheduleClose(e)}
                                >
                                  <span class="dg-cell-label">{col().label}</span>
                                  <Show
                                    when={r().origin === 'ghost'}
                                    fallback={
                                      <Show
                                        when={col().options !== undefined && col().options!.length > 0 && effectiveSelectTrigger(col()) === 'instant' && col().editable !== false}
                                        fallback={
                                          <Show
                                            when={isEditing()}
                                            fallback={
                                              <span class="dg-inline-display" title={r().errorMessage ?? undefined}>
                                                {formatDisplayCell(col(), val())}
                                              </span>
                                            }
                                          >
                                            <Show
                                              when={col().options !== undefined && col().options!.length > 0}
                                              fallback={
                                                <input
                                                  ref={(el) => {
                                                    queueMicrotask(() => {
                                                      el.focus();
                                                      el.select();
                                                    });
                                                  }}
                                                  type={col().type === 'number' ? 'number' : 'text'}
                                                  class="dg-inline-input"
                                                  value={editDraft()}
                                                  onInput={(e) => setEditDraft(e.currentTarget.value)}
                                                  onBlur={() => commitInlineEdit(r(), col())}
                                                  onKeyDown={(e) => {
                                                    if (e.key === 'Enter') {
                                                      e.preventDefault();
                                                      commitInlineEdit(r(), col());
                                                    } else if (e.key === 'Escape') {
                                                      e.preventDefault();
                                                      setEditingCell(null);
                                                    }
                                                  }}
                                                />
                                              }
                                            >
                                              <select
                                                ref={(el) => {
                                                  queueMicrotask(() => {
                                                    el.focus();
                                                    if (effectiveSelectTrigger(col()) === 'auto-open') {
                                                      try {
                                                        (el as HTMLSelectElement & { showPicker?: () => void }).showPicker?.();
                                                      } catch {
                                                        // Fallback cleanly when browser blocks programmatic showPicker.
                                                      }
                                                    }
                                                  });
                                                }}
                                                class="dg-inline-select"
                                                value={editDraft()}
                                                onChange={(e) => {
                                                  setEditDraft(e.currentTarget.value);
                                                  commitInlineEdit(r(), col());
                                                }}
                                                onBlur={() => setEditingCell(null)}
                                              >
                                                <For each={resolveCellOptions(col().options ?? [], editDraft())} keyed={(opt) => opt}>
                                                  {(opt) => (
                                                    <option value={opt()} selected={opt() === editDraft()}>
                                                      {opt()}
                                                    </option>
                                                  )}
                                                </For>
                                              </select>
                                            </Show>
                                          </Show>
                                        }
                                      >
                                        {(() => {
                                          const curStatus = () => {
                                            const raw = val();
                                            return raw === null || raw === undefined || String(raw) === ''
                                              ? (col().options![0] ?? '')
                                              : String(raw);
                                          };
                                          return (
                                            <select
                                              class="dg-inline-select dg-inline-select-direct"
                                              disabled={r().syncState === 'deleted'}
                                              aria-label={`${col().label} for row ${String(r().id)}`}
                                              value={curStatus()}
                                              onChange={(e) => {
                                                const nextVal = e.currentTarget.value;
                                                if (Object.is(val(), nextVal)) return;
                                                void props.engine.enqueueWrite([
                                                  { kind: 'cell', rowId: r().id, columnId: col().id, nextValue: nextVal },
                                                ]);
                                              }}
                                            >
                                              <For each={resolveCellOptions(col().options ?? [], curStatus())} keyed={(opt) => opt}>
                                                {(opt) => (
                                                  <option value={opt()} selected={opt() === curStatus()}>
                                                    {opt()}
                                                  </option>
                                                )}
                                              </For>
                                            </select>
                                          );
                                        })()}
                                      </Show>
                                    }
                                  >
                                    <Show
                                      when={col().editable !== false}
                                      fallback={<span style={{ color: 'var(--ink-muted)', 'font-size': '11px' }}>new</span>}
                                    >
                                      <Show
                                        when={col().options !== undefined && col().options!.length > 0}
                                        fallback={
                                          <input
                                            type={col().type === 'number' ? 'number' : 'text'}
                                            class="dg-inline-input"
                                            placeholder={`+ ${col().label}`}
                                            aria-label={`New ${col().label}`}
                                            value={String(ghostDraft()[col().id] ?? '')}
                                            onInput={(e) => {
                                              const v = e.currentTarget.value;
                                              setGhostDraft((prev) => ({ ...prev, [col().id]: v }));
                                            }}
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') {
                                                e.preventDefault();
                                                commitGhostCreate();
                                              }
                                            }}
                                          />
                                        }
                                      >
                                        <select
                                          class="dg-inline-select"
                                          aria-label={`New ${col().label}`}
                                          value={String(ghostDraft()[col().id] ?? col().options![0] ?? '')}
                                          onChange={(e) => {
                                            const v = e.currentTarget.value;
                                            setGhostDraft((prev) => ({ ...prev, [col().id]: v }));
                                          }}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                              e.preventDefault();
                                              commitGhostCreate();
                                            }
                                          }}
                                        >
                                          <For each={col().options ?? []} keyed={(opt) => opt}>
                                            {(opt) => <option value={opt()}>{opt()}</option>}
                                          </For>
                                        </select>
                                      </Show>
                                    </Show>
                                  </Show>
                                </div>
                              );
                            }}
                          </For>

                          <div class="dg-cell" role="gridcell" style={{ gap: '4px', 'justify-content': 'flex-end' }}>
                            <Show
                              when={r().origin === 'real'}
                              fallback={
                                <button type="button" class="dg-mini-action" data-grid-action="create-ghost">
                                  Add
                                </button>
                              }
                            >
                              <Show when={props.renderPreview}>
                                <button type="button" class="dg-mini-action" data-grid-action="preview" title="Quick preview">
                                  ⋯
                                </button>
                              </Show>
                              <Show
                                when={r().syncState === 'deleted'}
                                fallback={
                                  <button
                                    type="button"
                                    class="dg-mini-action dg-mini-action-danger"
                                    data-grid-action="delete"
                                    title="Stage row deletion"
                                  >
                                    ×
                                  </button>
                                }
                              >
                                <button type="button" class="dg-mini-action" data-grid-action="restore" title="Restore row">
                                  ↺
                                </button>
                              </Show>
                            </Show>
                          </div>
                        </div>
                      );
                    }}
                  </Show>
                );
              }}
            </For>
          </div>
        </div>

        <Show when={dirtyTotal() > 0 || selectedIds().length > 0}>
          <div class="dg-staging-bar">
            <div style={{ display: 'flex', 'flex-wrap': 'wrap', gap: '8px', 'align-items': 'center' }}>
              <Show when={selectedIds().length > 0}>
                <span class="dg-badge dg-badge-accent">{selectedIds().length} selected</span>
                <button
                  type="button"
                  class="dg-btn dg-btn-danger"
                  onClick={() => {
                    const intents = selectedIds().map((rowId) => ({ kind: 'delete' as const, rowId }));
                    void props.engine.enqueueWrite(intents);
                    setSelectedIds([]);
                  }}
                >
                  Delete Selected
                </button>
              </Show>
              <button
                type="button"
                class="dg-btn"
                disabled={!props.engine.overlay.canUndo()}
                onClick={() => {
                  if (props.engine.overlay.undo()) props.engine.notify();
                }}
              >
                Undo (Ctrl+Z)
              </button>
              <button
                type="button"
                class="dg-btn"
                disabled={!props.engine.overlay.canRedo()}
                onClick={() => {
                  if (props.engine.overlay.redo()) props.engine.notify();
                }}
              >
                Redo
              </button>
              <button
                type="button"
                class="dg-btn"
                disabled={dirtyTotal() === 0}
                onClick={() => {
                  props.engine.overlay.discardAll();
                  props.engine.notify();
                  setCommitBanner(null);
                }}
              >
                Discard
              </button>
            </div>

            <Show when={dirtyTotal() > 0}>
              <button
                type="button"
                class="dg-btn dg-btn-primary"
                disabled={commitPhase() === 'committing'}
                onClick={() => void commitAll()}
              >
                {commitPhase() === 'committing'
                  ? 'Committing...'
                  : `Commit ${String(dirtyTotal())} Staged Change${dirtyTotal() === 1 ? '' : 's'}`}
              </button>
            </Show>
          </div>
        </Show>

        <Show when={props.renderPreview}>
          {(renderFn) => (
            <HoverPreview
              state={hover.state}
              interaction="passive"
              renderPreview={renderFn()}
              onClose={hover.closeNow}
              onPopoverEnter={hover.onPopoverEnter}
              onPopoverLeave={hover.onPopoverLeave}
              onMountPopover={hover.registerPopoverEl}
            />
          )}
        </Show>

        <PastePreviewDialog
          dialogState={() => (pasteOpen() ? 'open' : 'closed')}
          payload={pastePayload}
          columns={props.columns}
          nextId={props.nextId}
          schema={props.schema}
          onApply={(importedRows) => {
            const firstRank = projected.rows.find((r) => r.origin === 'real')?.rank ?? null;
            const ranks = importedRows.map((_, idx) => generateKeyBetween(null, firstRank, false) + String(idx));
            void props.engine.enqueueWrite([{ kind: 'paste', rows: importedRows, ranks }]);
            setAnnouncement(`Staged ${String(importedRows.length)} imported rows.`);
          }}
          onClose={() => setPasteOpen(false)}
        />

        <div class="dg-sr-only" aria-live="polite">
          {announcement()}
        </div>
      </section>
    </GridDIContext>
  );
}
