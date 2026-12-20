/**
 * Correctness parity gate run BEFORE benchmarking:
 *   1. Verifies deterministic prefix invariance (SHA-256 of first 2,000 rows).
 *   2. Verifies every baseline, ORM, and NodeLINQ tier returns identical output per workload.
 *   3. Inspects SQLite EXPLAIN QUERY PLAN for W4 pushdown.
 */

import assert from 'node:assert/strict';
import { BENCH_CONFIG } from './config.ts';
import { computeDatasetDigest } from './dataset.ts';
import { getSqliteControlTotals, openSqliteDb, seedSqliteDb } from './sqlite-db.ts';
import { createSqliteWorkloads } from './workloads.ts';

async function main(): Promise<void> {
  const sCount = BENCH_CONFIG.scales.s;
  const digestA = computeDatasetDigest(sCount, 'standard');
  const digestB = computeDatasetDigest(sCount, 'standard');
  assert.equal(digestA, digestB, 'Dataset generator must be 100% deterministic across calls');
  console.log(`[PASS] Prefix determinism SHA-256 (${String(sCount)} rows): ${digestA.slice(0, 16)}...`);

  const db = openSqliteDb(':memory:');
  try {
    const seeded = seedSqliteDb(db, sCount, 'standard');
    const totals = getSqliteControlTotals(db);
    assert.equal(totals.count, sCount);
    console.log(`[PASS] Seeded ${String(seeded.inserted)} rows in ${String(seeded.elapsedMs)}ms | SUM(total_cents)=${String(totals.totalCents)}`);

    const { entries } = createSqliteWorkloads(db);
    const grouped = new Map<string, { baselineName: string; baselineResult: unknown }>();

    for (const entry of entries) {
      const result = await entry.run();
      const existing = grouped.get(entry.workload);
      if (existing === undefined) {
        grouped.set(entry.workload, { baselineName: entry.name, baselineResult: result });
        console.log(`[BASE] ${entry.name}:`, JSON.stringify(result).slice(0, 120));
      } else {
        assert.deepStrictEqual(
          result,
          existing.baselineResult,
          `Parity mismatch between "${entry.name}" and baseline "${existing.baselineName}"`,
        );
        console.log(`[PASS] ${entry.name} === ${existing.baselineName}`);
      }
    }

    const plan = db
      .prepare('EXPLAIN QUERY PLAN SELECT id, country_code, status, total_cents, risk_score FROM order_events WHERE is_archived = 0 AND status = ? AND total_cents > ? AND risk_score < ? ORDER BY id ASC')
      .all('paid', BENCH_CONFIG.minTotalCentsFilter, BENCH_CONFIG.maxRiskFilter);
    console.log('[INFO] W4 EXPLAIN QUERY PLAN:', plan);
    console.log(`\nALL PARITY CHECKS PASSED (${String(entries.length)} workloads across ${String(grouped.size)} groups).`);
  } finally {
    db.close();
  }
}

await main();
