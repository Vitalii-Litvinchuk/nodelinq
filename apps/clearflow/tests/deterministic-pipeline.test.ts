import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createFakeTimeProvider } from '@nodelinq/core/time/testing';
import { createPartnerClient } from '../server/adapters/partner-client.ts';
import { createPerimeterLimiter } from '../server/adapters/perimeter-limiter.ts';
import { buildBatchDigestBuffer, normalizeOrder } from '../server/domain/order-normalizer.ts';
import { createPayloadScanner } from '../server/domain/payload-scanner.ts';
import { createReferenceCatalog } from '../server/domain/reference-catalog.ts';
import { createSlaScheduler } from '../server/domain/sla-scheduler.ts';
import { createTelemetryWindow } from '../server/domain/telemetry-window.ts';
import { createClearingMesh } from '../server/pipeline/clearing-mesh.ts';
import { createLiveTriageHub } from '../server/pipeline/live-triage-hub.ts';
import { CustomerTier, EnqueueStatus, WorkerExecutionMode } from '../shared/config.ts';
import type { ClearedOrderRecord, RawOrderInput } from '../shared/contracts.ts';

function makeRaw(id: string, overrides: Partial<RawOrderInput> = {}): RawOrderInput {
  return {
    id,
    merchantId: 'm-acme',
    customerName: 'Olena Kovalenko',
    email: 'olena@example.org',
    country: 'UA',
    currency: 'EUR',
    amountCents: 250_000,
    binPrefix: '411111',
    itemCount: 2,
    tier: CustomerTier.Standard,
    note: 'Standard delivery 📦',
    createdAtMs: 1_700_000_000_000,
    ...overrides,
  };
}

describe('ClearFlow deterministic pipeline (FakeTimeProvider)', () => {
  it('enforces all perimeter limiters, frozen catalogs, search scanners, SLA heap, and ring buffer', async () => {
    const fakeTime = createFakeTimeProvider(1_700_000_000_000);
    const catalog = createReferenceCatalog();
    const scanner = await createPayloadScanner();
    const sla = createSlaScheduler();
    const telemetry = createTelemetryWindow(4);
    const limiter = createPerimeterLimiter({
      timeProvider: fakeTime,
      globalTokenLimit: 10,
      globalTokensPerPeriod: 5,
      merchantWindowLimit: 2,
      merchantWindowMs: 1000,
      bulkWindowLimit: 1,
      partnerConcurrencyLimit: 4,
    });

    try {
      assert.equal(catalog.sanctionedCountries.has('IR'), true);
      assert.equal(catalog.merchantFeeBps.getOrDefault('m-acme', 0), 190);
      assert.deepEqual(scanner.scanTextFields('Alice', 'please wire immediately'), ['blocked-term']);

      const norm = normalizeOrder(
        makeRaw('ORD-1', { country: 'IR', binPrefix: '400099' }),
        catalog,
        ['blocked-term'],
      );
      assert.equal(norm.priorityRank, 0);
      assert.ok(norm.scanFlags.includes('sanctioned-country'));
      assert.ok(norm.scanFlags.includes('high-risk-bin'));
      assert.ok(norm.scanFlags.includes('blocked-term'));

      const digest = buildBatchDigestBuffer([norm]);
      assert.equal(digest.amountsInt32.length, 1);
      assert.equal(digest.feesFloat32.length, 1);
      assert.equal(digest.summaryBytes.length, 1);

      sla.schedule({ orderId: 'ORD-LATE', merchantId: 'm-acme', dueAtMs: fakeTime.getUtcNow() + 500 });
      sla.schedule({ orderId: 'ORD-SOON', merchantId: 'm-acme', dueAtMs: fakeTime.getUtcNow() + 100 });
      assert.equal(sla.peekNext()?.orderId, 'ORD-SOON');
      assert.equal(sla.drainOverdue(fakeTime.getUtcNow() + 200).length, 1);

      for (const ms of [10, 20, 30, 40, 50]) telemetry.record(ms);
      assert.equal(telemetry.snapshot().count, 4);
      assert.ok(telemetry.snapshot().p95Ms >= 40);

      // Chained limiter allows 2 per merchant window, blocks 3rd, recovers after FakeTimeProvider.advance()
      const a1 = limiter.tryAcquireOrder('m-acme');
      const a2 = limiter.tryAcquireOrder('m-acme');
      const a3 = limiter.tryAcquireOrder('m-acme');
      assert.equal(a1.kind, 'acquired');
      assert.equal(a2.kind, 'acquired');
      assert.equal(a3.kind, 'rejected');
      if (a1.kind === 'acquired') a1.lease.dispose();
      if (a2.kind === 'acquired') a2.lease.dispose();

      fakeTime.advance(1100);
      const a4 = limiter.tryAcquireOrder('m-acme');
      assert.equal(a4.kind, 'acquired');
      if (a4.kind === 'acquired') a4.lease.dispose();

      const b1 = limiter.tryAcquireBulkImport();
      const b2 = limiter.tryAcquireBulkImport();
      assert.equal(b1.kind, 'acquired');
      assert.equal(b2.kind, 'rejected');
      if (b1.kind === 'acquired') b1.lease.dispose();
    } finally {
      limiter.dispose();
    }
  });

  it('routes orders sequentially through Dataflow JoinBlock, resilience fallback, PeriodicTimer, and LiveTriageHub', async () => {
    const fakeTime = createFakeTimeProvider(1_700_000_000_000);
    const catalog = createReferenceCatalog();
    const sla = createSlaScheduler();
    const telemetry = createTelemetryWindow(32);
    const limiter = createPerimeterLimiter({ timeProvider: fakeTime });
    const persisted: ClearedOrderRecord[] = [];
    let fallbackHits = 0;

    const partnerClient = createPartnerClient({
      baseUrl: 'http://127.0.0.1:1',
      limiter: limiter.partnerConcurrency,
      timeProvider: fakeTime,
      maxRetryAttempts: 1,
      hedgeDelayMs: 1000,
      onFallbackUsed: () => {
        fallbackHits++;
      },
      fetchImpl: async (url) => {
        if (url.includes('ORD-FAIL')) {
          return { ok: false, status: 503, json: async () => ({}) };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            authorized: true,
            authCode: 'OK-LIVE',
            fxRate: 1.09,
            binRiskScore: url.includes('400099') ? 0.85 : 0.1,
          }),
        };
      },
    });

    const mesh = createClearingMesh({
      partnerClient,
      slaScheduler: sla,
      telemetryWindow: telemetry,
      timeProvider: fakeTime,
      batchFlushSize: 2,
      batchFlushIntervalMs: 100,
      workerMode: WorkerExecutionMode.Inline,
      onPersistBatch: (batch) => {
        persisted.push(...batch);
      },
    });

    const hub = createLiveTriageHub(0.45);
    const abort = new AbortController();
    hub.attachChannel(mesh.triageReader, abort.signal);

    try {
      const normalOrder = normalizeOrder(makeRaw('ORD-OK', { amountCents: 10_000 }), catalog, []);
      const riskyOrder = normalizeOrder(makeRaw('ORD-RISK', { binPrefix: '400099', tier: CustomerTier.Vip }), catalog, ['high-risk-bin']);
      const fallbackOrder = normalizeOrder(makeRaw('ORD-FAIL'), catalog, []);

      assert.equal(mesh.ingest(normalOrder), EnqueueStatus.Accepted);
      assert.equal(mesh.ingest(riskyOrder), EnqueueStatus.Accepted);
      assert.equal(mesh.ingest(fallbackOrder), EnqueueStatus.Accepted);

      // Advance fake clock concurrently with drain so retry backoff resolves deterministically
      const drainPromise = mesh.drainAndDispose();
      for (let i = 0; i < 20; i++) {
        await fakeTime.advanceAsync(100);
      }
      await drainPromise;
      abort.abort();

      // Wait one microtask tick for channels-bridge drain
      await new Promise((r) => setTimeout(r, 40));

      assert.equal(persisted.length, 3);
      assert.ok(fallbackHits >= 1);
      assert.equal(mesh.getCounters().ingested, 3);

      const snapshot = hub.getTopSnapshot();
      assert.ok(snapshot.some((r) => r.id === 'ORD-RISK'));
      assert.ok(snapshot.every((r) => r.riskScore >= 0.45));

      // Verify explicit manual circuit breaker control
      partnerClient.isolateBreaker();
      assert.equal(partnerClient.getBreakerState(), 'isolated');
      partnerClient.closeBreaker();
      assert.equal(partnerClient.getBreakerState(), 'closed');

      // Verify LiveParam update suppresses/filters reactively
      let updates = 0;
      const unsub = hub.subscribeTop(() => {
        updates++;
      });
      hub.setMinRisk(0.95);
      assert.ok(updates >= 1);
      unsub();
    } finally {
      hub.dispose();
      limiter.dispose();
    }
  });
});
