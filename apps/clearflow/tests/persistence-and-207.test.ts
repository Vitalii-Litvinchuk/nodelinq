import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { openStorageRepo } from '../server/adapters/storage-repo.ts';
import { commitDecisionBatch } from '../server/pipeline/decision-committer.ts';
import { createLiveTriageHub } from '../server/pipeline/live-triage-hub.ts';
import { startClearFlowServer } from '../server/http-server.ts';
import { computeReorderRank, parseAndValidateClipboard } from '../web/src/grid/triage-engine.ts';
import { ExecutionSource, SeedMode, WorkerExecutionMode } from '../shared/config.ts';
import type { ClearedOrderRecord } from '../shared/contracts.ts';

function sampleRecord(id: string, country: string, riskScore: number, status: ClearedOrderRecord['status']): ClearedOrderRecord {
  return {
    id,
    merchantId: 'm-acme',
    customerName: 'Taras Petrenko',
    country,
    currency: 'USD',
    amountCents: 100_000,
    usdCents: 100_000,
    feeCents: 1900,
    riskScore,
    marginScore: 1.5,
    status,
    decision: status === 'approved' ? 'approve' : 'hold',
    rank: `a${id.slice(-1)}`,
    note: 'Initial note',
    scanFlags: [],
    authCode: 'AUTH-1',
    executionSource: ExecutionSource.Partner,
    version: 1,
    updatedAtMs: 1_700_000_000_000,
    createdAtMs: 1_700_000_000_000,
  };
}

describe('ClearFlow persistence, queryable adapters, HTTP 207, and grid helpers', () => {
  it('hydrates via asyncFromBatches, queries via Kysely & Drizzle, and returns HTTP 207 on partial conflicts', async () => {
    const repo = openStorageRepo(':memory:');
    const hub = createLiveTriageHub(0.4);
    try {
      repo.upsertBatch([
        sampleRecord('ORD-1', 'US', 0.88, 'flagged'),
        sampleRecord('ORD-2', 'DE', 0.62, 'review'),
        sampleRecord('ORD-3', 'US', 0.15, 'approved'),
      ]);

      const hydrated = await repo.hydrateTriageRecords(2);
      assert.equal(hydrated.length, 2);
      hub.upsertMany(hydrated);

      const highRisk = await repo.queryHighRiskViaKysely(0.5, 10);
      assert.deepEqual(highRisk.map((r) => r.id), ['ORD-1', 'ORD-2']);

      const analytics = await repo.queryCountryAnalyticsViaDrizzle();
      const usRow = analytics.find((r) => r.country === 'US');
      assert.equal(usRow?.orderCount, 2);
      assert.equal(usRow?.totalUsdCents, 200_000);

      const sqlPreview = repo.inspectCompiledSql(0.5, 'US');
      assert.ok(sqlPreview.sqlite.includes('cleared_orders'));
      assert.ok(sqlPreview.postgres.includes('$1'));

      // Partial conflict: ORD-1 matches version 1, ORD-2 sends stale version 99 -> HTTP 207
      const response = commitDecisionBatch(
        [
          { id: 'ORD-1', expectedVersion: 1, status: 'approved', decision: 'approve', note: 'Cleared' },
          { id: 'ORD-2', expectedVersion: 99, status: 'blocked', decision: 'reject' },
        ],
        { repo, hub, nowMs: () => 1_700_000_005_000 },
      );

      assert.equal(response.status, 207);
      assert.deepEqual(response.succeededIds, ['ORD-1']);
      assert.equal(response.failed.length, 1);
      assert.equal(response.failed[0]?.rowId, 'ORD-2');
      assert.equal(repo.getById('ORD-1')?.version, 2);
      assert.equal(repo.getById('ORD-2')?.version, 1);
    } finally {
      hub.dispose();
      repo.close();
    }
  });

  it('computes base-62 fractional reorder ranks and detects CWE-1236 clipboard injections', async () => {
    const mid = computeReorderRank('a0', 'a1');
    assert.ok(mid.rank > 'a0' && mid.rank < 'a1');

    const imported = await parseAndValidateClipboard(
      'id,status,decision,note\nORD-1,approved,approve,=HYPERLINK("http://evil")',
    );
    assert.equal(imported.rows.length, 1);
    assert.ok(imported.issues.some((i) => i.severity === 'cwe-1236'));
  });

  it('serves REST + SSE end-to-end on an ephemeral loopback port', async () => {
    const app = await startClearFlowServer({
      port: 0,
      dbPath: ':memory:',
      workerMode: WorkerExecutionMode.Inline,
      seedMode: SeedMode.SeedInitial,
    });
    try {
      const healthRes = await fetch(`${app.baseUrl}/api/health`);
      assert.equal(healthRes.status, 200);
      const health = (await healthRes.json()) as { status: string; simdStatus: string };
      assert.equal(health.status, 'healthy');

      // Toxic byte 0x00 rejected by SIMD/scalar perimeter scanner
      const toxicRes = await fetch(`${app.baseUrl}/api/ingest`, {
        method: 'POST',
        body: new Uint8Array([0x7b, 0x00, 0x7d]),
      });
      assert.equal(toxicRes.status, 400);

      // Trigger analytics endpoint (Drizzle + dual-dialect SQL preview)
      const analyticsRes = await fetch(`${app.baseUrl}/api/analytics`);
      assert.equal(analyticsRes.status, 200);
      const analytics = (await analyticsRes.json()) as { sqlPreview: { sqlite: string; postgres: string } };
      assert.ok(analytics.sqlPreview.sqlite.length > 0);
      assert.ok(analytics.sqlPreview.postgres.length > 0);
    } finally {
      await app.close();
    }
  });
});
