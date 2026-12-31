/**
 * Batch operator decision committer with optimistic version locking:
 * returns HTTP 200 when all patches succeed or HTTP 207 Multi-Status on partial conflicts,
 * syncing LiveTriageHub and forwarding settled/approved orders back to ClearingMesh.
 */

import type {
  BatchDecisionResponse,
  ClearedOrderRecord,
  DecisionPatchRequest,
  DecisionPatchResult,
} from '../../shared/contracts.ts';
import type { StorageRepo } from '../adapters/storage-repo.ts';
import type { LiveTriageHub } from './live-triage-hub.ts';

export interface CommitDecisionDeps {
  readonly repo: StorageRepo;
  readonly hub: LiveTriageHub;
  readonly onSettled?: (record: ClearedOrderRecord) => void;
  readonly nowMs?: () => number;
}

/** Commit a batch of operator decisions with per-row optimistic conflict isolation (200 / 207). */
export function commitDecisionBatch(
  patches: readonly DecisionPatchRequest[],
  deps: CommitDecisionDeps,
): BatchDecisionResponse {
  const now = deps.nowMs ? deps.nowMs() : Date.now();
  const results: DecisionPatchResult[] = [];
  const succeededIds: string[] = [];
  const failed: Array<{ readonly rowId: string; readonly message: string; readonly serverRecord?: ClearedOrderRecord }> = [];
  const updatedForHub: ClearedOrderRecord[] = [];

  for (const patch of patches) {
    const res = deps.repo.applyDecisionWithOptimisticLock(patch, now);
    results.push(res);
    if (res.kind === 'ok') {
      succeededIds.push(res.id);
      updatedForHub.push(res.record);
      if (res.record.status === 'approved' || res.record.status === 'settled') {
        deps.onSettled?.(res.record);
      }
    } else {
      failed.push({
        rowId: res.id,
        message: res.error,
        ...(res.record ? { serverRecord: res.record } : {}),
      });
    }
  }

  if (updatedForHub.length > 0) {
    deps.hub.upsertMany(updatedForHub);
  }

  return {
    status: failed.length === 0 ? 200 : 207,
    results,
    succeededIds,
    failed,
  };
}
