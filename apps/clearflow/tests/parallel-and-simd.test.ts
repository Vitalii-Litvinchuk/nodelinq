import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createBufferBlock, receiveAsync, sendAsync } from '@nodelinq/async/dataflow';
import { disposeWorkerPool } from '@nodelinq/parallel';
import { createClearingWorkerBlocks, scoreAmountsParallel } from '../server/adapters/scoring-worker.ts';
import { createPayloadScanner } from '../server/domain/payload-scanner.ts';
import { createReferenceCatalog } from '../server/domain/reference-catalog.ts';
import { normalizeOrder } from '../server/domain/order-normalizer.ts';
import { AuthVerdict, CustomerTier, ExecutionSource, ScanVerdict } from '../shared/config.ts';
import type { ScoringTaskOutput } from '../server/domain/risk-kernel.worker-ops.ts';

describe('ClearFlow Wasm SIMD, SharedArrayBuffer parallel, and Dataflow workers', () => {
  it('scans large binary buffers via @nodelinq/parallel/search-simd', async () => {
    const scanner = await createPayloadScanner();
    const cleanBuf = new Uint8Array(8192).fill(0x41);
    assert.equal(scanner.scanRawBytes(cleanBuf).verdict, ScanVerdict.Clean);

    cleanBuf[7000] = 0x1b;
    const hit = scanner.scanRawBytes(cleanBuf);
    assert.equal(hit.verdict, ScanVerdict.Blocked);
    assert.ok(hit.flags.some((f) => f.includes('toxic-byte')));
  });

  it('runs CSP-safe static ESM worker stages via .asParallel() and dataflow-workers', async () => {
    const amounts = new Float64Array(256);
    for (let i = 0; i < amounts.length; i++) amounts[i] = i * 10;

    try {
      const summary = await scoreAmountsParallel(amounts, 500);
      assert.ok(summary.highAmounts instanceof Float64Array);
      assert.ok(summary.riskVector instanceof Float64Array);
      assert.equal(summary.highAmounts.length, summary.riskVector.length);
      assert.ok(summary.totalRiskSum > 0);

      const { scoreBlock, checksumAction } = createClearingWorkerBlocks();
      const outBuf = createBufferBlock<ScoringTaskOutput>();
      scoreBlock.linkTo(outBuf as unknown as Parameters<typeof scoreBlock.linkTo>[0], { propagateCompletion: true });

      const catalog = createReferenceCatalog();
      const order = normalizeOrder(
        {
          id: 'ORD-W1',
          merchantId: 'm-vortex',
          customerName: 'Worker Test',
          email: 'w@example.org',
          country: 'US',
          currency: 'USD',
          amountCents: 450_000,
          binPrefix: '400099',
          itemCount: 3,
          tier: CustomerTier.Standard,
          note: 'High value checkout',
          createdAtMs: 1_700_000_000_000,
        },
        catalog,
        ['high-risk-bin'],
      );

      await sendAsync(scoreBlock as unknown as Parameters<typeof sendAsync>[0], {
        order,
        auth: {
          orderId: order.id,
          authVerdict: AuthVerdict.Authorized,
          authCode: 'AUTH-W',
          fxRate: 1.0,
          binRiskScore: 0.8,
          providerLatencyMs: 12,
          executionSource: ExecutionSource.Partner,
          correlationId: 'corr-w1',
        },
      });
      const scored = await receiveAsync(outBuf);
      assert.equal(scored.orderId, 'ORD-W1');
      assert.equal(scored.status, 'flagged');

      await sendAsync(checksumAction as unknown as Parameters<typeof sendAsync>[0], scored);
      scoreBlock.complete();
      checksumAction.complete();
      await Promise.all([outBuf.completion, checksumAction.completion]);
    } finally {
      await disposeWorkerPool();
    }
  });
});
