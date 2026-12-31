import { autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom';
import { createEffect, createSignal, onSettled, Show, type Element as SolidElement } from 'solid-js';

export type PopoverVisibility = 'open' | 'closed';
export type PopoverInteraction = 'interactive' | 'passive';

export interface HoverPreviewState<TRow> {
  readonly anchorEl: HTMLElement | null;
  readonly row: TRow | null;
  readonly visibility: PopoverVisibility;
}

export interface HoverPreviewProps<TRow> {
  readonly state: () => HoverPreviewState<TRow>;
  readonly anchorCssVar?: string;
  readonly interaction?: PopoverInteraction;
  readonly renderPreview: (row: TRow) => SolidElement;
  readonly onClose: () => void;
  readonly onPopoverEnter: () => void;
  readonly onPopoverLeave: (ev: PointerEvent) => void;
  readonly onMountPopover?: (el: HTMLElement | null) => void;
}

const INITIAL_HOVER_DELAY_MS = 350;
const WARM_TRANSFER_DELAY_MS = 1;
const WARM_GROUP_WINDOW_MS = 400;

function supportsCssAnchorPositioning(): boolean {
  return (
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('anchor-name: --a') &&
    CSS.supports('position-anchor: --a')
  );
}

/**
 * Manages 350ms hover-intent delay, 1ms warm delay-group transfer, safePolygon cursor grace,
 * and touch detection without blocking interactive editing.
 */
export function useHoverPreviewController<TRow>() {
  const [state, setState] = createSignal<HoverPreviewState<TRow>>({
    anchorEl: null,
    row: null,
    visibility: 'closed',
  });

  let openTimer: ReturnType<typeof setTimeout> | null = null;
  let closeTimer: ReturnType<typeof setTimeout> | null = null;
  let lastClosedAt = 0;
  let hoveredPopover = false;
  let activeAnchor: HTMLElement | null = null;
  let popoverEl: HTMLElement | null = null;

  const clearTimers = () => {
    if (openTimer !== null) {
      clearTimeout(openTimer);
      openTimer = null;
    }
    if (closeTimer !== null) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
  };

  const closeNow = () => {
    clearTimers();
    if (state().visibility === 'open') {
      lastClosedAt = performance.now();
    }
    activeAnchor = null;
    hoveredPopover = false;
    setState({ anchorEl: null, row: null, visibility: 'closed' });
  };

  const isCoarsePointer = () =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: none), (pointer: coarse)').matches;

  const scheduleOpen = (anchorEl: HTMLElement, row: TRow) => {
    if (isCoarsePointer()) return;
    if (state().visibility === 'open' && activeAnchor === anchorEl && state().row === row) {
      if (closeTimer !== null) {
        clearTimeout(closeTimer);
        closeTimer = null;
      }
      return;
    }
    clearTimers();
    const wasOpen = state().visibility === 'open';
    const isWarm = wasOpen || performance.now() - lastClosedAt < WARM_GROUP_WINDOW_MS;
    activeAnchor = anchorEl;
    hoveredPopover = false;
    if (wasOpen) {
      setState({ anchorEl, row, visibility: 'open' });
      return;
    }
    if (isWarm) {
      openTimer = setTimeout(() => {
        openTimer = null;
        setState({ anchorEl, row, visibility: 'open' });
      }, WARM_TRANSFER_DELAY_MS);
      return;
    }
    openTimer = setTimeout(() => {
      openTimer = null;
      setState({ anchorEl, row, visibility: 'open' });
    }, INITIAL_HOVER_DELAY_MS);
  };

  const openOnTap = (anchorEl: HTMLElement, row: TRow) => {
    clearTimers();
    activeAnchor = anchorEl;
    setState({ anchorEl, row, visibility: 'open' });
  };

  const isInsideSafePolygon = (ev: PointerEvent): boolean => {
    if (!activeAnchor || !popoverEl) return false;
    const a = activeAnchor.getBoundingClientRect();
    const p = popoverEl.getBoundingClientRect();
    const minX = Math.min(a.left, p.left) - 16;
    const maxX = Math.max(a.right, p.right) + 16;
    const minY = Math.min(a.top, p.top) - 12;
    const maxY = Math.max(a.bottom, p.bottom) + 12;
    return ev.clientX >= minX && ev.clientX <= maxX && ev.clientY >= minY && ev.clientY <= maxY;
  };

  const scheduleClose = (ev?: PointerEvent) => {
    if (openTimer !== null) {
      clearTimeout(openTimer);
      openTimer = null;
    }
    if (ev && isInsideSafePolygon(ev)) {
      if (closeTimer !== null) clearTimeout(closeTimer);
      closeTimer = setTimeout(() => {
        if (!hoveredPopover) closeNow();
      }, 160);
      return;
    }
    if (closeTimer !== null) clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      if (!hoveredPopover) closeNow();
    }, 110);
  };

  onSettled(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && state().visibility === 'open') {
        closeNow();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      clearTimers();
    };
  });

  return {
    state,
    scheduleOpen,
    openOnTap,
    scheduleClose,
    closeNow,
    onPopoverEnter: () => {
      hoveredPopover = true;
      if (closeTimer !== null) {
        clearTimeout(closeTimer);
        closeTimer = null;
      }
    },
    onPopoverLeave: (ev: PointerEvent) => {
      hoveredPopover = false;
      scheduleClose(ev);
    },
    registerPopoverEl: (el: HTMLElement | null) => {
      popoverEl = el;
    },
  };
}

/**
 * WCAG 1.4.13 Hover Preview card rendered via non-blocking `popover="hint"` (progressive
 * CSS Anchor Positioning or `@floating-ui/dom` fallback), plus `<dialog closedby="any">` on touch.
 */
export function HoverPreview<TRow>(props: HoverPreviewProps<TRow>) {
  let floatingRef: HTMLDivElement | undefined;
  let touchDialogRef: HTMLDialogElement | undefined;

  const isCoarsePointer = () =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: none), (pointer: coarse)').matches;

  const cssAnchors = supportsCssAnchorPositioning();
  const anchorName = props.anchorCssVar ?? '--grid-preview-anchor';

  createEffect(
    () => props.state(),
    (st) => {
      if (isCoarsePointer()) {
        if (touchDialogRef) {
          if (st.visibility === 'open' && !touchDialogRef.open) {
            touchDialogRef.showModal();
          } else if (st.visibility === 'closed' && touchDialogRef.open) {
            touchDialogRef.close();
          }
        }
        return;
      }

      const el = floatingRef;
      if (!el) return;

      const anchor = st.anchorEl;
      if (st.visibility === 'closed' || !anchor || !st.row) {
        try {
          if (typeof el.hidePopover === 'function' && el.matches(':popover-open')) {
            el.hidePopover();
          }
        } catch {
          // Ignore browser popover state mismatch on unmount.
        }
        return;
      }

      if (cssAnchors) {
        anchor.style.setProperty('anchor-name', anchorName);
      }

      try {
        if (typeof el.showPopover === 'function') {
          if (el.matches(':popover-open')) {
            el.hidePopover();
          }
          el.showPopover();
        }
      } catch {
        // Fallback positioned manually below if showPopover is unavailable.
      }

      if (cssAnchors) {
        return () => {
          anchor.style.removeProperty('anchor-name');
        };
      }

      const cleanupAuto = autoUpdate(anchor, el, () => {
        void computePosition(anchor, el, {
          placement: 'bottom-start',
          middleware: [offset(6), flip(), shift({ padding: 8 })],
        }).then(({ x, y }) => {
          el.style.position = 'fixed';
          el.style.left = `${String(Math.round(x))}px`;
          el.style.top = `${String(Math.round(y))}px`;
        });
      });

      return () => {
        cleanupAuto();
      };
    },
  );

  return (
    <>
      <div
        ref={(el) => {
          floatingRef = el;
          props.onMountPopover?.(el);
        }}
        class="dg-hover-popover"
        popover="hint"
        role={props.interaction === 'interactive' ? 'dialog' : 'tooltip'}
        data-anchor-active={cssAnchors ? 'true' : 'false'}
        style={{
          display: props.state().visibility === 'open' && !isCoarsePointer() ? 'block' : undefined,
        }}
        onPointerEnter={props.onPopoverEnter}
        onPointerLeave={(e) => props.onPopoverLeave(e)}
      >
        <Show when={props.state().row} keyed>
          {(row) => props.renderPreview(row)}
        </Show>
      </div>

      <dialog
        ref={touchDialogRef}
        class="dg-dialog"
        closedby="any"
        onClose={props.onClose}
      >
        <Show when={props.state().row} keyed>
          {(row) => (
            <div>
              {props.renderPreview(row)}
              <div style={{ 'margin-top': '10px', 'text-align': 'right' }}>
                <button type="button" class="dg-btn" onClick={props.onClose}>
                  Close
                </button>
              </div>
            </div>
          )}
        </Show>
      </dialog>
    </>
  );
}
