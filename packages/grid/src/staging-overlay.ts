/**
 * Unit-of-Work StagingOverlay with cell-level deltas, compact inverse Undo/Redo stack,
 * 207 partial-commit handling, and conflict-aware rebase over confirmed base rows.
 */

import { GRID_DEFAULTS } from './config.ts';
import type {
  BatchCommitReport,
  ColumnId,
  ConflictEntry,
  GridRowView,
  InverseCommand,
  RowError,
  RowId,
  StagedRowDelta,
  StagingOverlay,
  StagingSummary,
} from './contracts.ts';

function readRowId<TRow extends object>(row: TRow): RowId {
  const id = (row as { readonly id?: unknown }).id;
  if (typeof id !== 'string' && typeof id !== 'number') {
    throw new TypeError('Grid row must have a string or number `id` field.');
  }
  return id;
}

/** Create an isolated Unit-of-Work StagingOverlay for batching CRUD mutations. */
export function createStagingOverlay<TRow extends object>(
  maxUndoDepth: number = GRID_DEFAULTS.maxUndoDepth,
): StagingOverlay<TRow> {
  const deltas = new Map<RowId, StagedRowDelta<TRow>>();
  const errors = new Map<RowId, RowError>();
  const pendingIds = new Set<RowId>();
  const undoStack: InverseCommand[] = [];
  const redoStack: InverseCommand[] = [];

  function pushCommand(cmd: InverseCommand): void {
    undoStack.push(cmd);
    if (undoStack.length > maxUndoDepth) {
      undoStack.shift();
    }
    redoStack.length = 0;
  }

  function ensureDelta(rowId: RowId): StagedRowDelta<TRow> {
    let entry = deltas.get(rowId);
    if (entry === undefined) {
      entry = { id: rowId, created: false, deleted: false, cells: new Map() };
      deltas.set(rowId, entry);
    }
    return entry;
  }

  function pruneIfClean(rowId: RowId): void {
    const entry = deltas.get(rowId);
    if (entry !== undefined && !entry.created && !entry.deleted && entry.rank === undefined && entry.cells.size === 0) {
      deltas.delete(rowId);
    }
  }

  function setDeltaCell(rowId: RowId, columnId: ColumnId, before: unknown, after: unknown): void {
    const entry = ensureDelta(rowId);
    const existing = entry.cells.get(columnId);
    const orig = existing !== undefined ? existing.before : before;
    if (Object.is(orig, after)) {
      entry.cells.delete(columnId);
      pruneIfClean(rowId);
    } else {
      entry.cells.set(columnId, { before: orig, after });
    }
  }

  return {
    getDelta: (rowId) => deltas.get(rowId),
    getAllDeltas: () => deltas,
    getError: (rowId) => errors.get(rowId),
    getAllErrors: () => errors,
    getPendingIds: () => pendingIds,
    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,

    getSummary(): StagingSummary {
      let created = 0;
      let updated = 0;
      let deleted = 0;
      for (const delta of deltas.values()) {
        if (delta.deleted) {
          if (!delta.created) deleted++;
        } else if (delta.created) {
          created++;
        } else if (delta.cells.size > 0 || delta.rank !== undefined) {
          updated++;
        }
      }
      return { created, updated, deleted };
    },

    stageCell(rowId, columnId, prevValue, nextValue): void {
      const existing = deltas.get(rowId)?.cells.get(columnId);
      const beforeForCmd = existing !== undefined ? existing.after : prevValue;
      if (Object.is(beforeForCmd, nextValue)) return;

      const apply = () => setDeltaCell(rowId, columnId, prevValue, nextValue);
      const revert = () => setDeltaCell(rowId, columnId, prevValue, beforeForCmd);
      apply();
      pushCommand({ label: `Edit ${String(columnId)}`, undo: revert, redo: apply });
    },

    stageCreate(row, rank): void {
      const rowId = readRowId(row);
      const apply = () => {
        deltas.set(rowId, {
          id: rowId,
          created: true,
          deleted: false,
          rank,
          initial: { ...row },
          cells: new Map(),
        });
      };
      const revert = () => {
        deltas.delete(rowId);
      };
      apply();
      pushCommand({ label: 'Create row', undo: revert, redo: apply });
    },

    stageDelete(rowId): void {
      const prev = deltas.get(rowId);
      const prevDeleted = prev?.deleted ?? false;
      const apply = () => {
        if (prev?.created) {
          deltas.delete(rowId);
        } else {
          const entry = ensureDelta(rowId);
          deltas.set(rowId, { ...entry, deleted: true });
        }
      };
      const revert = () => {
        if (prev === undefined) {
          deltas.delete(rowId);
        } else if (prev.created) {
          deltas.set(rowId, prev);
        } else {
          const cur = ensureDelta(rowId);
          deltas.set(rowId, { ...cur, deleted: prevDeleted });
          pruneIfClean(rowId);
        }
      };
      apply();
      pushCommand({ label: 'Delete row', undo: revert, redo: apply });
    },

    stageRestore(rowId): void {
      const prev = deltas.get(rowId);
      if (prev === undefined || !prev.deleted) return;
      const apply = () => {
        const cur = deltas.get(rowId);
        if (cur !== undefined) {
          deltas.set(rowId, { ...cur, deleted: false });
          pruneIfClean(rowId);
        }
      };
      const revert = () => {
        const cur = ensureDelta(rowId);
        deltas.set(rowId, { ...cur, deleted: true });
      };
      apply();
      pushCommand({ label: 'Restore row', undo: revert, redo: apply });
    },

    stageReorder(rowId, prevRank, nextRank): void {
      if (prevRank === nextRank) return;
      const beforeRank = deltas.get(rowId)?.rank;
      const apply = () => {
        const cur = ensureDelta(rowId);
        deltas.set(rowId, { ...cur, rank: nextRank });
      };
      const revert = () => {
        const cur = deltas.get(rowId);
        if (cur === undefined) return;
        deltas.set(rowId, { ...cur, rank: beforeRank });
        pruneIfClean(rowId);
      };
      apply();
      pushCommand({ label: 'Reorder row', undo: revert, redo: apply });
    },

    stageBatchPaste(rows, ranks): void {
      if (rows.length === 0) return;
      const entries = rows.map((row, idx) => ({
        rowId: readRowId(row),
        row: { ...row },
        rank: ranks[idx] ?? 'V',
      }));
      const apply = () => {
        for (let i = 0; i < entries.length; i++) {
          const item = entries[i]!;
          deltas.set(item.rowId, {
            id: item.rowId,
            created: true,
            deleted: false,
            rank: item.rank,
            initial: item.row,
            cells: new Map(),
          });
        }
      };
      const revert = () => {
        for (let i = 0; i < entries.length; i++) {
          deltas.delete(entries[i]!.rowId);
        }
      };
      apply();
      pushCommand({ label: `Paste ${String(entries.length)} rows`, undo: revert, redo: apply });
    },

    undo(): boolean {
      const cmd = undoStack.pop();
      if (cmd === undefined) return false;
      cmd.undo();
      redoStack.push(cmd);
      return true;
    },

    redo(): boolean {
      const cmd = redoStack.pop();
      if (cmd === undefined) return false;
      cmd.redo();
      undoStack.push(cmd);
      return true;
    },

    markPending(ids, pending): void {
      for (let i = 0; i < ids.length; i++) {
        if (pending) pendingIds.add(ids[i]!);
        else pendingIds.delete(ids[i]!);
      }
    },

    applyPartialCommit(report: BatchCommitReport): void {
      for (let i = 0; i < report.succeededIds.length; i++) {
        const id = report.succeededIds[i]!;
        deltas.delete(id);
        errors.delete(id);
        pendingIds.delete(id);
      }
      for (const [rowId, err] of report.failed.entries()) {
        errors.set(rowId, err);
        pendingIds.delete(rowId);
      }
    },

    rebaseOverBase(confirmedRows: readonly TRow[]): readonly ConflictEntry[] {
      const byId = new Map<RowId, TRow>();
      for (let i = 0; i < confirmedRows.length; i++) {
        const r = confirmedRows[i]!;
        byId.set(readRowId(r), r);
      }
      const conflicts: ConflictEntry[] = [];
      for (const [rowId, delta] of deltas.entries()) {
        if (delta.created) continue;
        const base = byId.get(rowId) as Record<string, unknown> | undefined;
        if (base === undefined) continue;
        for (const [colId, patch] of delta.cells.entries()) {
          const incoming = base[colId];
          if (!Object.is(incoming, patch.before) && !Object.is(incoming, patch.after)) {
            conflicts.push({
              rowId,
              columnId: colId,
              baseValue: patch.before,
              stagedValue: patch.after,
              incomingValue: incoming,
            });
          }
        }
      }
      return conflicts;
    },

    mergeWithBase(
      confirmedRows: readonly TRow[],
      getRank: (row: TRow, index: number) => string,
    ): readonly GridRowView<TRow>[] {
      const out: GridRowView<TRow>[] = [];
      const seenIds = new Set<RowId>();

      for (let i = 0; i < confirmedRows.length; i++) {
        const base = confirmedRows[i]!;
        const id = readRowId(base);
        seenIds.add(id);
        const delta = deltas.get(id);
        const err = errors.get(id);
        if (delta === undefined) {
          out.push({
            id,
            rank: getRank(base, i),
            data: base,
            isDirty: false,
            isStagedNew: false,
            isStagedDeleted: false,
            isPending: pendingIds.has(id),
            validationError: err?.message,
          });
          continue;
        }
        const merged = { ...(base as Record<string, unknown>) };
        for (const [colId, cell] of delta.cells.entries()) {
          merged[colId] = cell.after;
        }
        out.push({
          id,
          rank: delta.rank ?? getRank(base, i),
          data: merged as TRow,
          isDirty: delta.cells.size > 0 || delta.rank !== undefined || delta.deleted,
          isStagedNew: delta.created,
          isStagedDeleted: delta.deleted,
          isPending: pendingIds.has(id),
          validationError: err?.message,
        });
      }

      for (const delta of deltas.values()) {
        if (!delta.created || delta.deleted || seenIds.has(delta.id) || delta.initial === undefined) {
          continue;
        }
        const merged = { ...(delta.initial as Record<string, unknown>) };
        for (const [colId, cell] of delta.cells.entries()) {
          merged[colId] = cell.after;
        }
        const err = errors.get(delta.id);
        out.push({
          id: delta.id,
          rank: delta.rank ?? 'z',
          data: merged as TRow,
          isDirty: true,
          isStagedNew: true,
          isStagedDeleted: false,
          isPending: pendingIds.has(delta.id),
          validationError: err?.message,
        });
      }

      return out;
    },

    discardAll(): void {
      deltas.clear();
      errors.clear();
      pendingIds.clear();
      undoStack.length = 0;
      redoStack.length = 0;
    },
  };
}
