/**
 * Pass B allocation profiling runner (MUST run with `--expose-gc`).
 * Measures true short-lived + long-lived allocations via HeapProfiler.startSampling,
 * Minor/Major GC pressure via PerformanceObserver, retained heap, and external memory.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BENCH_CONFIG } from './config.ts';
import type { AllocationReport } from './contracts.ts';
import { openSqliteDb, seedSqliteDb } from './sqlite-db.ts';
import { measureAllocations } from './telemetry.ts';
import { createSqliteWorkloads, parseProfileArg, parseScaleArg } from './workloads.ts';

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const scale = parseScaleArg(argv);
  const profile = parseProfileArg(argv);
  const count = BENCH_CONFIG.scales[scale];
  const iterFlag = argv.find((a) => a.startsWith('--iterations='));
  const parsedIter = iterFlag ? Number(iterFlag.split('=')[1]) : NaN;
  const iterations = Number.isInteger(parsedIter) && parsedIter > 0 ? parsedIter : scale === 'l' ? 15 : scale === 'm' ? 50 : 80;

  const db = openSqliteDb();
  try {
    seedSqliteDb(db, count, profile);
    console.log(`Pass B Allocations (scale=${scale}, N=${String(count)}, profile=${profile}, iterations=${String(iterations)})`);

    const { entries } = createSqliteWorkloads(db);
    const reports: AllocationReport[] = [];

    for (const entry of entries) {
      const report = await measureAllocations(entry.name, entry.run, {
        warmup: 3,
        iterations,
        samplingInterval: BENCH_CONFIG.samplingIntervalBytes,
      });
      reports.push(report);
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

    mkdirSync(BENCH_CONFIG.defaultReportsDir, { recursive: true });
    const outPath = join(BENCH_CONFIG.defaultReportsDir, 'latest-pass-b.json');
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
          iterations,
          samplingIntervalBytes: BENCH_CONFIG.samplingIntervalBytes,
          reports,
        },
        null,
        2,
      ),
      'utf8',
    );
    console.log(`Saved Pass B report to ${outPath}`);
  } finally {
    db.close();
  }
}

await main();
