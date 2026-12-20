/**
 * Pass A timing runner using `tinybench` v6 (NO V8 inspector attached).
 * Produces mean, median, p75, p99, RME, and ops/sec and saves JSON to `reports/latest-pass-a.json`.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Bench } from 'tinybench';
import { BENCH_CONFIG } from './config.ts';
import type { BenchEntryReport } from './contracts.ts';
import { openSqliteDb, seedSqliteDb } from './sqlite-db.ts';
import { createSqliteWorkloads, parseProfileArg, parseScaleArg } from './workloads.ts';

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const scale = parseScaleArg(argv);
  const profile = parseProfileArg(argv);
  const count = BENCH_CONFIG.scales[scale];

  const db = openSqliteDb();
  try {
    const seedStats = seedSqliteDb(db, count, profile);
    console.log(`Pass A Timing (scale=${scale}, N=${String(count)}, profile=${profile}, seeded in ${String(seedStats.elapsedMs)}ms)`);

    const { entries } = createSqliteWorkloads(db);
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

    mkdirSync(BENCH_CONFIG.defaultReportsDir, { recursive: true });
    const outPath = join(BENCH_CONFIG.defaultReportsDir, 'latest-pass-a.json');
    writeFileSync(
      outPath,
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          nodeVersion: process.version,
          v8Version: process.versions.v8,
          scale,
          rowCount: count,
          profile,
          reports,
        },
        null,
        2,
      ),
      'utf8',
    );
    console.log(`Saved Pass A report to ${outPath}`);
  } finally {
    db.close();
  }
}

await main();
