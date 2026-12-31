import { createSignal, onSettled, type Accessor } from 'solid-js';
import { generateKeyBetween, type RowId } from '@nodelinq/grid';

export type RowOrigin = 'ghost' | 'real';

export interface GridDndControllerOptions<TRow> {
  readonly rows: Accessor<readonly { readonly id: RowId; readonly rank: string; readonly data: TRow; readonly origin?: RowOrigin }[]>;
  readonly getScrollElement: () => HTMLDivElement | null;
  readonly onReorder: (rowId: RowId, prevRank: string, nextRank: string) => void;
  readonly onAnnounce: (message: string) => void;
}

export interface GridDndController {
  readonly activeDragId: Accessor<RowId | null>;
  readonly activeDragIndex: Accessor<number | null>;
  readonly dropTargetId: Accessor<RowId | null>;
  readonly dropPosition: Accessor<'before' | 'after' | null>;
  readonly keyboardGrabbedId: Accessor<RowId | null>;
  readonly onDragStart: (rowId: RowId, ev: DragEvent) => void;
  readonly onDragOverViewport: (ev: DragEvent) => void;
  readonly onDropViewport: (ev: DragEvent) => void;
  readonly onDragEnd: () => void;
  readonly onHandleKeyDown: (rowId: RowId, label: string, ev: KeyboardEvent) => void;
}

const AUTOSCROLL_ZONE_PX = 48;
const AUTOSCROLL_STEP_PX = 10;

/**
 * Virtualized HTML5 Drag and Drop + WCAG 2.5.7 keyboard reordering controller.
 * - Uses delegated `dragover` hit-testing (no `dragleave` flicker).
 * - Pins `activeDragIndex` in virtualizer and clears stale state on `Escape` or `pointermove`.
 * - Calculates O(1) Base-62 midpoint rank keys via `generateKeyBetween`.
 */
export function createGridDndController<TRow>(
  options: GridDndControllerOptions<TRow>,
): GridDndController {
  const [activeDragId, setActiveDragId] = createSignal<RowId | null>(null);
  const [activeDragIndex, setActiveDragIndex] = createSignal<number | null>(null);
  const [dropTargetId, setDropTargetId] = createSignal<RowId | null>(null);
  const [dropPosition, setDropPosition] = createSignal<'before' | 'after' | null>(null);
  const [keyboardGrabbedId, setKeyboardGrabbedId] = createSignal<RowId | null>(null);

  let rafId: number | null = null;
  let scrollVelocity = 0;

  const stopAutoScroll = () => {
    scrollVelocity = 0;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  };

  const pumpAutoScroll = () => {
    if (scrollVelocity === 0) {
      rafId = null;
      return;
    }
    const el = options.getScrollElement();
    if (el) {
      el.scrollTop += scrollVelocity;
    }
    rafId = requestAnimationFrame(pumpAutoScroll);
  };

  const clearDrag = () => {
    setActiveDragId(null);
    setActiveDragIndex(null);
    setDropTargetId(null);
    setDropPosition(null);
    stopAutoScroll();
  };

  const commitMove = (draggedId: RowId, targetId: RowId, position: 'before' | 'after') => {
    const items = options.rows().filter((r) => r.origin !== 'ghost');
    const draggedIdx = items.findIndex((r) => r.id === draggedId);
    const targetIdx = items.findIndex((r) => r.id === targetId);
    if (draggedIdx < 0 || targetIdx < 0 || draggedIdx === targetIdx) return;

    const dragged = items[draggedIdx]!;
    const remaining = items.filter((r) => r.id !== draggedId);
    const adjTargetIdx = remaining.findIndex((r) => r.id === targetId);
    if (adjTargetIdx < 0) return;

    const insertIdx = position === 'before' ? adjTargetIdx : adjTargetIdx + 1;
    const prevRow = insertIdx > 0 ? remaining[insertIdx - 1] : undefined;
    const nextRow = insertIdx < remaining.length ? remaining[insertIdx] : undefined;
    const nextRank = generateKeyBetween(prevRow?.rank ?? null, nextRow?.rank ?? null, false);
    options.onReorder(draggedId, dragged.rank, nextRank);
    options.onAnnounce(`Moved row ${String(draggedId)} ${position} row ${String(targetId)}.`);
  };

  onSettled(() => {
    const onEscape = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        if (activeDragId() !== null) {
          clearDrag();
          options.onAnnounce('Drag reorder cancelled.');
        }
        if (keyboardGrabbedId() !== null) {
          setKeyboardGrabbedId(null);
          options.onAnnounce('Keyboard reorder released.');
        }
      }
    };
    const onPointerRecovery = (ev: PointerEvent) => {
      if (activeDragId() !== null && ev.buttons === 0) {
        clearDrag();
      }
    };
    window.addEventListener('keydown', onEscape);
    window.addEventListener('pointermove', onPointerRecovery);
    return () => {
      window.removeEventListener('keydown', onEscape);
      window.removeEventListener('pointermove', onPointerRecovery);
      stopAutoScroll();
    };
  });

  return {
    activeDragId,
    activeDragIndex,
    dropTargetId,
    dropPosition,
    keyboardGrabbedId,

    onDragStart(rowId, ev) {
      const idx = options.rows().findIndex((r) => r.id === rowId);
      if (idx < 0) return;
      setActiveDragId(rowId);
      setActiveDragIndex(idx);
      if (ev.dataTransfer) {
        ev.dataTransfer.effectAllowed = 'move';
        ev.dataTransfer.setData('text/plain', String(rowId));
      }
    },

    onDragOverViewport(ev) {
      if (activeDragId() === null) return;
      ev.preventDefault();
      if (ev.dataTransfer) {
        ev.dataTransfer.dropEffect = 'move';
      }

      const scroller = options.getScrollElement();
      if (scroller) {
        const rect = scroller.getBoundingClientRect();
        if (ev.clientY - rect.top < AUTOSCROLL_ZONE_PX) {
          scrollVelocity = -AUTOSCROLL_STEP_PX;
          if (rafId === null) rafId = requestAnimationFrame(pumpAutoScroll);
        } else if (rect.bottom - ev.clientY < AUTOSCROLL_ZONE_PX) {
          scrollVelocity = AUTOSCROLL_STEP_PX;
          if (rafId === null) rafId = requestAnimationFrame(pumpAutoScroll);
        } else {
          stopAutoScroll();
        }
      }

      const targetEl = (ev.target instanceof HTMLElement ? ev.target : null)?.closest<HTMLElement>('[data-row-id]');
      if (!targetEl) return;
      const rawId = targetEl.dataset.rowId;
      if (rawId === undefined || rawId === 'ghost') return;
      const row = options.rows().find((r) => String(r.id) === rawId);
      if (!row || row.id === activeDragId()) return;

      const box = targetEl.getBoundingClientRect();
      const pos: 'before' | 'after' = ev.clientY < box.top + box.height / 2 ? 'before' : 'after';
      setDropTargetId(row.id);
      setDropPosition(pos);
    },

    onDropViewport(ev) {
      const draggedId = activeDragId();
      const targetId = dropTargetId();
      const pos = dropPosition();
      if (draggedId === null || targetId === null || pos === null) {
        clearDrag();
        return;
      }
      ev.preventDefault();
      commitMove(draggedId, targetId, pos);
      clearDrag();
    },

    onDragEnd() {
      clearDrag();
    },

    onHandleKeyDown(rowId, label, ev) {
      if (ev.key === ' ' || ev.key === 'Enter') {
        ev.preventDefault();
        if (keyboardGrabbedId() === rowId) {
          setKeyboardGrabbedId(null);
          options.onAnnounce(`Dropped ${label}.`);
        } else {
          setKeyboardGrabbedId(rowId);
          options.onAnnounce(`Grabbed ${label}. Press ArrowUp or ArrowDown to move, Space to drop, Escape to cancel.`);
        }
        return;
      }

      const items = options.rows().filter((r) => r.origin !== 'ghost');
      const curIdx = items.findIndex((r) => r.id === rowId);
      if (curIdx < 0) return;

      const movingUp = ev.key === 'ArrowUp' && (keyboardGrabbedId() === rowId || ev.altKey);
      const movingDown = ev.key === 'ArrowDown' && (keyboardGrabbedId() === rowId || ev.altKey);

      if (movingUp && curIdx > 0) {
        ev.preventDefault();
        commitMove(rowId, items[curIdx - 1]!.id, 'before');
      } else if (movingDown && curIdx < items.length - 1) {
        ev.preventDefault();
        commitMove(rowId, items[curIdx + 1]!.id, 'after');
      }
    },
  };
}
