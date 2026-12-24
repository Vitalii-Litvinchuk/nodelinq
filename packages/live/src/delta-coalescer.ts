/**
 * Per-key delta coalescing for atomic batch() mutations.
 */

import { DeltaKind } from './config.ts';
import type { CollectionDelta } from './contracts.ts';

function mergeOneDelta<T, K>(
  existing: CollectionDelta<T, K> | undefined,
  incoming: CollectionDelta<T, K>,
  map: Map<K, CollectionDelta<T, K>>,
): void {
  if (existing === undefined) {
    map.set(incoming.key, incoming);
    return;
  }
  if (existing.kind === DeltaKind.Insert) {
    if (incoming.kind === DeltaKind.Delete) {
      // insert(A) + delete(A) cancels out completely.
      map.delete(incoming.key);
    } else {
      // insert(A) + insert/update(A') collapses into insert(A').
      map.set(incoming.key, { kind: DeltaKind.Insert, key: incoming.key, next: incoming.next });
    }
    return;
  }
  if (existing.kind === DeltaKind.Update) {
    if (incoming.kind === DeltaKind.Delete) {
      // update(A->A') + delete(A') collapses into delete(A).
      map.set(incoming.key, { kind: DeltaKind.Delete, key: incoming.key, prev: existing.prev });
    } else {
      // update(A->A') + update/insert(A'') collapses into update(A->A'').
      map.set(incoming.key, {
        kind: DeltaKind.Update,
        key: incoming.key,
        prev: existing.prev,
        next: incoming.next,
      });
    }
    return;
  }
  // existing.kind === DeltaKind.Delete
  if (incoming.kind === DeltaKind.Insert || incoming.kind === DeltaKind.Update) {
    // delete(A) + insert(A') collapses into update(A->A').
    map.set(incoming.key, {
      kind: DeltaKind.Update,
      key: incoming.key,
      prev: existing.prev,
      next: incoming.next,
    });
  }
}

/** Coalesce a sequence of deltas so each primary key appears at most once. */
export function coalesceDeltas<T, K>(deltas: readonly CollectionDelta<T, K>[]): CollectionDelta<T, K>[] {
  if (deltas.length <= 1) {
    return [...deltas];
  }
  const merged = new Map<K, CollectionDelta<T, K>>();
  for (let i = 0; i < deltas.length; i++) {
    const delta = deltas[i]!;
    mergeOneDelta(merged.get(delta.key), delta, merged);
  }
  return [...merged.values()];
}
