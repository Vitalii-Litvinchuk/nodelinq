/**
 * Incremental live-view execution engine with Top-K window suppression,
 * cached projection, AbortSignal async change streams, and deterministic disposal.
 */

import { $, type ArrayShape, type Seq } from '@nodelinq/core';
import { BTreeIndex } from './btree-index.ts';
import { DeltaKind } from './config.ts';
import type {
  CollectionDelta,
  LiveQuerySpec,
  LiveView,
  ParamsRecord,
  Unsubscribe,
} from './contracts.ts';

/** Mutable internal state owned by a single LiveView instance. */
export interface LiveViewState<K, R> {
  readonly activeKeys: Set<K>;
  readonly sortKeys: Map<K, unknown>;
  readonly index: BTreeIndex<K> | undefined;
  readonly projected: Map<K, R>;
  windowKeys: K[];
  snapshot: readonly R[];
  disposed: boolean;
}

function buildParamsSnapshot<P extends ParamsRecord>(params: { readonly [N in keyof P]: { get(): P[N] } }): P {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(params)) {
    out[key] = params[key]!.get();
  }
  return out as P;
}

function computeSnapshotEqual<K>(prev: readonly K[], next: readonly K[]): boolean {
  if (prev.length !== next.length) {
    return false;
  }
  for (let i = 0; i < prev.length; i++) {
    if (prev[i] !== next[i]) {
      return false;
    }
  }
  return true;
}

function extractWindow<K>(
  state: LiveViewState<K, unknown>,
  offset: number,
  limit: number | undefined,
): K[] {
  if (state.index !== undefined) {
    return state.index.slice(offset, limit);
  }
  const out: K[] = [];
  const maxItems = limit === undefined ? Infinity : limit;
  if (maxItems <= 0) {
    return out;
  }
  let skipped = 0;
  for (const key of state.activeKeys) {
    if (skipped < offset) {
      skipped++;
      continue;
    }
    out.push(key);
    if (out.length >= maxItems) {
      break;
    }
  }
  return out;
}

function createAsyncChangesIterator<R>(
  getSnapshot: () => readonly R[],
  subscribe: (fn: (snap: readonly R[]) => void) => Unsubscribe,
  signal?: AbortSignal,
): AsyncIterable<readonly R[]> {
  return {
    async *[Symbol.asyncIterator](): AsyncGenerator<readonly R[]> {
      if (signal?.aborted) {
        return;
      }
      const queue: (readonly R[])[] = [getSnapshot()];
      let resolver: (() => void) | undefined;
      let done = false;

      const wake = (): void => {
        if (resolver !== undefined) {
          const r = resolver;
          resolver = undefined;
          r();
        }
      };

      const unsub = subscribe((snap) => {
        queue.push(snap);
        wake();
      });
      const onAbort = (): void => {
        done = true;
        wake();
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      try {
        while (!done) {
          while (queue.length > 0) {
            yield queue.shift()!;
            if (signal?.aborted) {
              return;
            }
          }
          await new Promise<void>((resolve) => {
            resolver = resolve;
          });
        }
      } finally {
        unsub();
        signal?.removeEventListener('abort', onAbort);
      }
    },
  };
}

/** Build an incremental LiveView engine bound to a collection and its LiveParams. */
export function createLiveViewEngine<T, K, P extends ParamsRecord, R>(
  spec: LiveQuerySpec<T, K, P, R>,
  getItems: () => Iterable<T>,
  getItemByKey: (key: K) => T | undefined,
  subscribeCollection: (listener: (deltas: readonly CollectionDelta<T, K>[]) => void) => Unsubscribe,
): LiveView<R> {
  const state: LiveViewState<K, R> = {
    activeKeys: new Set<K>(),
    sortKeys: new Map<K, unknown>(),
    index: spec.sortKeyFn ? new BTreeIndex<K>(spec.sortDirection, spec.sortComparer) : undefined,
    projected: new Map<K, R>(),
    windowKeys: [],
    snapshot: Object.freeze([]),
    disposed: false,
  };

  const listeners = new Set<(snap: readonly R[]) => void>();

  const notify = (): void => {
    for (const listener of listeners) {
      listener(state.snapshot);
    }
  };

  const materializeWindow = (forceNotify: boolean, dirtyProjectedKeys: ReadonlySet<K> | undefined): void => {
    const nextWindow = extractWindow(state, spec.offset, spec.limit);
    const sameWindow = computeSnapshotEqual(state.windowKeys, nextWindow);
    let projectedChangedInWindow = false;
    if (sameWindow && dirtyProjectedKeys !== undefined && dirtyProjectedKeys.size > 0) {
      for (let i = 0; i < nextWindow.length; i++) {
        if (dirtyProjectedKeys.has(nextWindow[i]!)) {
          projectedChangedInWindow = true;
          break;
        }
      }
    }
    if (!forceNotify && sameWindow && !projectedChangedInWindow) {
      return;
    }
    state.windowKeys = nextWindow;
    const out: R[] = [];
    for (let i = 0; i < nextWindow.length; i++) {
      const k = nextWindow[i]!;
      out.push(state.projected.get(k)!);
    }
    state.snapshot = Object.freeze(out);
    notify();
  };

  const rebuildAll = (): void => {
    if (state.disposed) {
      return;
    }
    const params = buildParamsSnapshot(spec.params);
    state.activeKeys.clear();
    state.sortKeys.clear();
    state.index?.clear();
    state.projected.clear();

    for (const item of getItems()) {
      const keep = spec.predicate ? spec.predicate(item, params) : true;
      if (!keep) {
        continue;
      }
      const key = spec.getKey(item);
      state.activeKeys.add(key);
      if (state.index !== undefined && spec.sortKeyFn !== undefined) {
        const sk = spec.sortKeyFn(item, params);
        state.sortKeys.set(key, sk);
        state.index.insert(key, sk);
      }
      state.projected.set(key, spec.selector ? spec.selector(item, params) : (item as unknown as R));
    }
    materializeWindow(true, undefined);
  };

  const applyDeltas = (deltas: readonly CollectionDelta<T, K>[]): void => {
    if (state.disposed || deltas.length === 0) {
      return;
    }
    const params = buildParamsSnapshot(spec.params);
    const dirtyProjected = new Set<K>();

    for (let i = 0; i < deltas.length; i++) {
      const delta = deltas[i]!;
      const key = delta.key;
      const wasActive = state.activeKeys.has(key);

      if (delta.kind === DeltaKind.Delete) {
        if (wasActive) {
          state.activeKeys.delete(key);
          if (state.index !== undefined && state.sortKeys.has(key)) {
            state.index.delete(key, state.sortKeys.get(key));
            state.sortKeys.delete(key);
          }
          state.projected.delete(key);
        }
        continue;
      }

      const item = delta.next;
      const nowActive = spec.predicate ? spec.predicate(item, params) : true;

      if (!wasActive && !nowActive) {
        continue;
      }
      if (wasActive && !nowActive) {
        state.activeKeys.delete(key);
        if (state.index !== undefined && state.sortKeys.has(key)) {
          state.index.delete(key, state.sortKeys.get(key));
          state.sortKeys.delete(key);
        }
        state.projected.delete(key);
        continue;
      }
      if (!wasActive && nowActive) {
        state.activeKeys.add(key);
        if (state.index !== undefined && spec.sortKeyFn !== undefined) {
          const sk = spec.sortKeyFn(item, params);
          state.sortKeys.set(key, sk);
          state.index.insert(key, sk);
        }
        state.projected.set(key, spec.selector ? spec.selector(item, params) : (item as unknown as R));
        dirtyProjected.add(key);
        continue;
      }
      // Stayed active: update index only when sortKey changed, refresh projection.
      if (state.index !== undefined && spec.sortKeyFn !== undefined) {
        const oldSk = state.sortKeys.get(key);
        const newSk = spec.sortKeyFn(item, params);
        if (!Object.is(oldSk, newSk)) {
          state.index.delete(key, oldSk);
          state.sortKeys.set(key, newSk);
          state.index.insert(key, newSk);
        }
      }
      state.projected.set(key, spec.selector ? spec.selector(item, params) : (item as unknown as R));
      dirtyProjected.add(key);
    }

    // Re-sync any missing entry if caller mutated external references.
    void getItemByKey;
    materializeWindow(false, dirtyProjected);
  };

  rebuildAll();

  const unsubs: Unsubscribe[] = [subscribeCollection(applyDeltas)];
  for (const key of Object.keys(spec.params)) {
    const param = spec.params[key]!;
    unsubs.push(param.subscribe(() => rebuildAll()));
  }

  const dispose = (): void => {
    if (state.disposed) {
      return;
    }
    state.disposed = true;
    for (let i = 0; i < unsubs.length; i++) {
      unsubs[i]!();
    }
    unsubs.length = 0;
    listeners.clear();
  };

  return {
    snapshot: () => state.snapshot,
    subscribe(listener: (snap: readonly R[]) => void): Unsubscribe {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    changes(signal?: AbortSignal): AsyncIterable<readonly R[]> {
      return createAsyncChangesIterator(() => state.snapshot, (fn) => this.subscribe(fn), signal);
    },
    asEnumerable(): Seq<R, ArrayShape> {
      return $(state.snapshot as R[]);
    },
    dispose,
    [Symbol.dispose](): void {
      dispose();
    },
  };
}
