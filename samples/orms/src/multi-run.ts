/**
 * Multi-process stability runner for Pass A timing benchmarks.
 * Spawns `runs` independent Node.js child processes (fresh V8 isolates) and
 * reports median + min–max spread per workload into `reports/multi-pass-a-<scale>.json`.
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BENCH_CONFIG } from './config.ts';
import type { BenchEntryReport } from './contracts.ts';
import { parseProfileArg, parseScaleArg } from './workloads.ts';

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1]! + sorted[mid]!) / 2;
  }
  return sorted[mid]!;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const scale = parseScaleArg(argv);
  const profile = parseProfileArg(argv);
  const runsFlag = argv.find((a) => a.startsWith('--runs='));
  const parsedRuns = runsFlag ? Number(runsFlag.split('=')[1]) : NaN;
  const runs = Number.isInteger(parsedRuns) && parsedRuns >= 2 ? parsedRuns : 5;
  const scriptPath = join(process.cwd(), 'dist', 'bench-runner.js');
  const reportPath = join(BENCH_CONFIG.defaultReportsDir, 'latest-pass-a.json');

  const allRuns: BenchEntryReport[][] = [];
  for (let i = 0; i < runs; i++) {
    console.log(`[multi-run ${String(i + 1)}/${String(runs)}] spawning fresh Node.js process (scale=${scale}, profile=${profile})...`);
    execFileSync(process.execPath, [scriptPath, `--scale=${scale}`, `--profile=${profile}`], {
      cwd: process.cwd(),
      stdio: 'pipe',
    });
    const parsed = JSON.parse(readFileSync(reportPath, 'utf8')) as { reports: BenchEntryReport[] };
    allRuns.push(parsed.reports);
  }

  const names = allRuns[0]!.map((r) => ({ name: r.name, workload: r.workload }));
  const summary = names.map(({ name, workload }, idx) => {
    const means = allRuns.map((run) => run[idx]!.meanMs);
    const p99s = allRuns.map((run) => run[idx]!.p99Ms);
    const ops = allRuns.map((run) => run[idx]!.opsPerSec);
    return {
      name,
      workload,
      medianOfMeansMs: Number(median(means).toFixed(4)),
      minMeanMs: Number(Math.min(...means).toFixed(4)),
      maxMeanMs: Number(Math.max(...means).toFixed(4)),
      spreadPct: Number((((Math.max(...means) - Math.min(...means)) / median(means)) * 100).toFixed(1)),
      medianOfP99Ms: Number(median(p99s).toFixed(4)),
      medianOpsPerSec: Math.round(median(ops)),
    };
  });

  console.log(`\nMulti-process Pass A summary (${String(runs)} isolated Node.js processes, scale=${scale}, N=${String(BENCH_CONFIG.scales[scale])}):`);
  console.table(summary);

  mkdirSync(BENCH_CONFIG.defaultReportsDir, { recursive: true });
  const outPath = join(BENCH_CONFIG.defaultReportsDir, `multi-pass-a-${scale}.json`);
  writeFileSync(
    outPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        nodeVersion: process.version,
        v8Version: process.versions.v8,
        runs,
        scale,
        rowCount: BENCH_CONFIG.scales[scale],
        profile,
        summary,
      },
      null,
      2,
    ),
    'utf8',
  );
  console.log(`Saved multi-process report to ${outPath}`);
}

await main();
