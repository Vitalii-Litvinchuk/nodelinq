/**
 * Algebraic optimizer for flat PipelineStage arrays.
 * Eliminates no-op skip stages and merges consecutive skip/take/numeric stages
 * before pipeline execution begins.
 */

import { StageKind } from '../config/linq.config.ts';
import type { PipelineStage } from '../contracts/linq.types.ts';

/**
 * Append a new stage to an immutable stage list while applying safe
 * algebraic simplifications.
 */
export function optimizeStages(
  existing: readonly PipelineStage[],
  incoming: PipelineStage,
): readonly PipelineStage[] {
  if (incoming.kind === StageKind.Skip && incoming.count <= 0) {
    return existing;
  }
  if (existing.length === 0) {
    return [incoming];
  }
  const last = existing[existing.length - 1] as PipelineStage;
  const merged = tryMergeStages(last, incoming);
  if (merged !== undefined) {
    const next = existing.slice(0, -1);
    next.push(merged);
    return next;
  }
  return [...existing, incoming];
}

function tryMergeStages(prev: PipelineStage, next: PipelineStage): PipelineStage | undefined {
  if (prev.kind === StageKind.Skip && next.kind === StageKind.Skip) {
    return { kind: StageKind.Skip, count: prev.count + next.count };
  }
  if (prev.kind === StageKind.Take && next.kind === StageKind.Take) {
    return { kind: StageKind.Take, count: Math.min(prev.count, next.count) };
  }
  if (prev.kind === StageKind.Numeric && next.kind === StageKind.Numeric) {
    return next;
  }
  if (prev.kind === StageKind.Order && next.kind === StageKind.Order) {
    return { kind: StageKind.Order, keys: [...prev.keys, ...next.keys] };
  }
  return undefined;
}
