import {
  defaultRangeExtractor,
  elementScroll,
  measureElement as tanstackMeasureElement,
  observeElementOffset,
  observeElementRect,
  Virtualizer,
  type Key,
  type Range,
  type VirtualItem,
} from '@tanstack/virtual-core';
import { createEffect, createSignal, onSettled, type Accessor } from 'solid-js';

export interface Solid2VirtualizerOptions<TKey extends Key = Key> {
  readonly getScrollElement: () => HTMLDivElement | null;
  readonly count: Accessor<number>;
  readonly estimateSize: (index: number) => number;
  readonly lanes?: Accessor<number>;
  readonly overscanPx?: number;
  readonly getItemKey?: (index: number) => TKey;
  readonly getPinnedIndices?: () => readonly number[];
}

export interface Solid2VirtualizerHandle<TKey extends Key = Key> {
  readonly virtualItems: Accessor<readonly VirtualItem<TKey>[]>;
  readonly totalSize: Accessor<number>;
  readonly measureElement: (el: HTMLElement | null) => void;
  readonly scrollToIndex: (index: number, align?: 'start' | 'center' | 'end' | 'auto') => void;
  readonly updateOptions: () => void;
}

/**
 * Solid 2.0 adapter over framework-agnostic `@tanstack/virtual-core` (v3.22+).
 * Supports dynamic `lanes` (`laneAssignmentMode: 'measured'`), pixel overscan,
 * and pinned indices in `rangeExtractor` (active drag item, ghost row).
 */
export function createSolid2Virtualizer<TKey extends Key = number>(
  options: Solid2VirtualizerOptions<TKey>,
): Solid2VirtualizerHandle<TKey> {
  const [virtualItems, setVirtualItems] = createSignal<readonly VirtualItem<TKey>[]>([]);
  const [totalSize, setTotalSize] = createSignal(0);

  const buildOptions = () => {
    const count = options.count();
    const lanes = Math.max(1, options.lanes?.() ?? 1);
    const est = Math.max(24, options.estimateSize(0));
    const overscan = Math.max(2, Math.ceil((options.overscanPx ?? 240) / est));

    return {
      count,
      getScrollElement: options.getScrollElement,
      estimateSize: options.estimateSize,
      scrollToFn: elementScroll,
      observeElementRect,
      observeElementOffset,
      measureElement: tanstackMeasureElement,
      lanes,
      laneAssignmentMode: 'measured' as const,
      overscan,
      getItemKey: options.getItemKey,
      rangeExtractor: (range: Range): number[] => {
        const base = defaultRangeExtractor(range);
        const pinned = options.getPinnedIndices?.();
        if (!pinned || pinned.length === 0) return base;
        const set = new Set<number>(base);
        for (const idx of pinned) {
          if (idx >= 0 && idx < range.count) {
            set.add(idx);
          }
        }
        return Array.from(set).sort((a, b) => a - b);
      },
      onChange: (inst: Virtualizer<HTMLDivElement, HTMLElement, TKey>) => {
        setVirtualItems([...inst.getVirtualItems()]);
        setTotalSize(inst.getTotalSize());
      },
    };
  };

  const instance = new Virtualizer<HTMLDivElement, HTMLElement, TKey>(buildOptions());

  const syncNow = () => {
    instance.setOptions(buildOptions());
    instance._willUpdate();
    setVirtualItems([...instance.getVirtualItems()]);
    setTotalSize(instance.getTotalSize());
  };

  onSettled(() => {
    const unmount = instance._didMount();
    syncNow();
    return () => unmount();
  });

  createEffect(
    () => ({
      count: options.count(),
      lanes: options.lanes?.() ?? 1,
      pinned: options.getPinnedIndices?.()?.join(',') ?? '',
    }),
    () => {
      syncNow();
    },
  );

  return {
    virtualItems,
    totalSize,
    measureElement: (el) => {
      instance.measureElement(el);
    },
    scrollToIndex: (index, align = 'auto') => {
      instance.scrollToIndex(index, { align });
    },
    updateOptions: syncNow,
  };
}
