/**
 * PostgreSQL parity & two-pass benchmark runner:
 *   - Default: runs parity checks (including SQLite cross-DB control totals), EXPLAIN (ANALYZE, BUFFERS), and Pass A (`tinybench`).
 *   - `--parity-only`: runs only the parity checks and EXPLAIN.
 *   - `--alloc`: runs Pass B V8 allocation profiling (requires `--expose-gc`).
 */

import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import postgres from 'postgres';
import { Bench } from 'tinybench';
import { BENCH_CONFIG } from './config.ts';
import type { AllocationReport, BenchEntryReport } from './contracts.ts';
import { createPgPool, getPostgresControlTotals, seedPostgresDb } from './pg-db.ts';
import { createPgWorkloads } from './pg-workloads.ts';
import { getSqliteControlTotals, openSqliteDb, seedSqliteDb } from './sqlite-db.ts';
import { measureAllocations } from './telemetry.ts';
import { parseProfileArg, parseScaleArg } from './workloads.ts';

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const scale = parseScaleArg(argv);
  const profile = parseProfileArg(argv);
  const parityOnly = argv.includes('--parity-only');
  const allocMode = argv.includes('--alloc');
  const count = BENCH_CONFIG.scales[scale];

  const pool = createPgPool();
  const pgJs = postgres(BENCH_CONFIG.defaultPgUrl, {
    max: 4,
    types: {
      bigint: {
        to: 20,
        from: [20],
        parse: (x: string) => Number(x),
        serialize: (x: number) => String(x),
      },
    },
  });

  try {
    const seeded = await seedPostgresDb(pool, count, profile);
    const pgTotals = await getPostgresControlTotals(pool);

    if (parityOnly || !allocMode) {
      const sqliteDb = openSqliteDb(':memory:');
      try {
        seedSqliteDb(sqliteDb, count, profile);
        const sqliteTotals = getSqliteControlTotals(sqliteDb);
        assert.deepStrictEqual(pgTotals, sqliteTotals, 'PostgreSQL control totals must match SQLite exactly');
        console.log(`[PASS] Cross-DB totals match (scale=${scale}, N=${String(count)}, PG seeded in ${String(seeded.elapsedMs)}ms):`, pgTotals);
      } finally {
        sqliteDb.close();
      }
    }

    const { entries, explainW4 } = await createPgWorkloads(pool, pgJs);
    const grouped = new Map<string, { baselineName: string; baselineResult: unknown }>();
    for (const entry of entries) {
      const result = await entry.run();
      const existing = grouped.get(entry.workload);
      if (existing === undefined) {
        grouped.set(entry.workload, { baselineName: entry.name, baselineResult: result });
        if (parityOnly) {
          console.log(`[BASE] ${entry.name}:`, JSON.stringify(result).slice(0, 120));
        }
      } else {
        assert.deepStrictEqual(result, existing.baselineResult, `PG parity mismatch: "${entry.name}" vs "${existing.baselineName}"`);
        if (parityOnly) {
          console.log(`[PASS] ${entry.name} === ${existing.baselineName}`);
        }
      }
    }
    console.log(`[PASS] PostgreSQL parity verified (${String(entries.length)} workloads across ${String(grouped.size)} groups).`);
    if (parityOnly) {
      console.log('[INFO] PG W4 EXPLAIN (ANALYZE, BUFFERS):');
      for (const line of explainW4) {
        console.log(`  ${line}`);
      }
      return;
    }

    mkdirSync(BENCH_CONFIG.defaultReportsDir, { recursive: true });

    if (allocMode) {
      const iterFlag = argv.find((a) => a.startsWith('--iterations='));
      const parsedIter = iterFlag ? Number(iterFlag.split('=')[1]) : NaN;
      const iterations = Number.isInteger(parsedIter) && parsedIter > 0 ? parsedIter : scale === 'l' ? 10 : scale === 'm' ? 30 : 50;
      console.log(`PostgreSQL Pass B Allocations (scale=${scale}, N=${String(count)}, profile=${profile}, iterations=${String(iterations)})`);
      const reports: AllocationReport[] = [];
      for (const entry of entries) {
        reports.push(
          await measureAllocations(entry.name, entry.run, {
            warmup: 2,
            iterations,
            samplingInterval: BENCH_CONFIG.samplingIntervalBytes,
          }),
        );
      }
      console.table(
        reports.map((r) => ({
          name: r.name,
          allocBytesPerOp: r.allocatedBytesPerOp,
          gcMinor: r.gcMinorCount,
          gcMajor: r.gcMajorCount,
          gcMs: r.gcTotalDurationMs,
          retainedDeltaB: r.retainedHeapDeltaBytes,
          externalDeltaB: r.externalDeltaBytes,
          rssDeltaMB: Number((r.rssDeltaBytes / (1024 * 1024)).toFixed(2)),
          peakRssMB: Number((r.peakRssBytes / (1024 * 1024)).toFixed(1)),
        })),
      );
      const outPath = join(BENCH_CONFIG.defaultReportsDir, `pg-pass-b-${scale}.json`);
      writeFileSync(
        outPath,
        JSON.stringify(
          {
            generatedAt: new Date().toISOString(),
            nodeVersion: process.version,
            v8Version: process.versions.v8,
            engine: 'postgresql-17',
            scale,
            rowCount: count,
            profile,
            iterations,
            samplingIntervalBytes: BENCH_CONFIG.samplingIntervalBytes,
            reports,
          },
          null,
          2,
        ),
        'utf8',
      );
      console.log(`Saved PG Pass B report to ${outPath}`);
      return;
    }

    console.log(`PostgreSQL Pass A Timing (scale=${scale}, N=${String(count)}, profile=${profile}, seeded in ${String(seeded.elapsedMs)}ms)`);
    const bench = new Bench({ warmupTime: 100, time: 300 });
    for (const entry of entries) {
      bench.add(entry.name, async () => {
        const res = await entry.run();
        if (res === null) {
          throw new Error('Unexpected null result');
        }
      });
    }
    await bench.run();

    const reports: BenchEntryReport[] = bench.tasks.map((task, idx) => {
      const stats = task.result.state === 'completed' ? task.result.latency : undefined;
      const throughput = task.result.state === 'completed' ? task.result.throughput : undefined;
      return {
        name: task.name,
        workload: entries[idx]!.workload,
        meanMs: Number((stats?.mean ?? 0).toFixed(4)),
        medianMs: Number((stats?.p50 ?? 0).toFixed(4)),
        p75Ms: Number((stats?.p75 ?? 0).toFixed(4)),
        p99Ms: Number((stats?.p99 ?? 0).toFixed(4)),
        opsPerSec: Math.round(throughput?.mean ?? 0),
        rmePct: Number((stats?.rme ?? 0).toFixed(2)),
        samples: task.runs,
      };
    });
    console.table(reports);

    const outPath = join(BENCH_CONFIG.defaultReportsDir, `pg-pass-a-${scale}.json`);
    writeFileSync(
      outPath,
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          nodeVersion: process.version,
          v8Version: process.versions.v8,
          engine: 'postgresql-17',
          scale,
          rowCount: count,
          profile,
          explainW4,
          reports,
        },
        null,
        2,
      ),
      'utf8',
    );
    console.log(`Saved PG Pass A report to ${outPath}`);
  } finally {
    await pgJs.end({ timeout: 2 });
    await pool.end();
  }
}

await main();
