import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildShiftSettlementReport } from '../cli/settlement-report.ts';
import { ExecutionSource } from '../shared/config.ts';
import type { ClearedOrderRecord } from '../shared/contracts.ts';

describe('ClearFlow CLI settlement report (opt-in ./bridge)', () => {
  it('computes grouped summaries, leftJoin merchant fees, binary buffers, and Readable NDJSON', async () => {
    const records: ClearedOrderRecord[] = [
      {
        id: 'ORD-10',
        merchantId: 'm-acme',
        customerName: 'Alice',
        country: 'US',
        currency: 'USD',
        amountCents: 100_000,
        usdCents: 100_000,
        feeCents: 1900,
        riskScore: 0.25,
        marginScore: 1.7,
        status: 'settled',
        decision: 'approve',
        rank: 'a0',
        note: '',
        scanFlags: [],
        authCode: 'A1',
        executionSource: ExecutionSource.Partner,
        version: 1,
        updatedAtMs: 1000,
        createdAtMs: 900,
      },
      {
        id: 'ORD-11',
        merchantId: 'm-vortex',
        customerName: 'Bob',
        country: 'DE',
        currency: 'EUR',
        amountCents: 200_000,
        usdCents: 218_000,
        feeCents: 5700,
        riskScore: 0.81,
        marginScore: 2.1,
        status: 'flagged',
        decision: 'escalate',
        rank: 'a1',
        note: '',
        scanFlags: ['high-risk-bin'],
        authCode: 'A2',
        executionSource: ExecutionSource.Partner,
        version: 1,
        updatedAtMs: 1005,
        createdAtMs: 950,
      },
    ];

    const report = await buildShiftSettlementReport(records);
    assert.equal(report.totalOrders, 2);
    assert.equal(report.statusCounts.get('settled'), 1);
    assert.equal(report.statusCounts.get('flagged'), 1);
    assert.equal(report.countryGrossUsd.get('US'), 1000);
    assert.equal(report.countryGrossUsd.get('DE'), 2180);
    assert.equal(report.merchantSummaries.length, 6);
    assert.equal(report.packedAmountsInt32.length, 2);
    assert.equal(report.packedRisksFloat32.length, 2);
    assert.equal(report.chunksCount, 1);
    assert.equal(report.ndjsonExport.split('\n').length, 2);
  });
});
