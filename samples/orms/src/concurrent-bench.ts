/**
 * Concurrent HTTP streaming benchmark (`node:http` + PostgreSQL 17 pool).
 * Compares eager `pool.query()` + `Array.filter().slice(50)` against cursor-backed
 * `@nodelinq/async` streaming under real simultaneous requests (throughput, p50/p95/p99,
 * peak RSS, and total GC pause duration).
 */

import http from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { constants, PerformanceObserver } from 'node:perf_hooks';
import { async$ } from '@nodelinq/async';
import postgres from 'postgres';
import { BENCH_CONFIG } from './config.ts';
import type { OrderEventDto, OrderEventRow } from './contracts.ts';
import { createPgPool, seedPostgresDb, streamPostgresWithCursor } from './pg-db.ts';
import { parseProfileArg, parseScaleArg } from './workloads.ts';

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) {
    return 0;
  }
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx]!;
}

async function runLoadScenario(
  label: string,
  url: string,
  totalRequests: number,
  concurrency: number,
): Promise<{
  readonly label: string;
  readonly totalRequests: number;
  readonly concurrency: number;
  readonly elapsedMs: number;
  readonly reqPerSec: number;
  readonly p50Ms: number;
  readonly p95Ms: number;
  readonly p99Ms: number;
  readonly gcMinorCount: number;
  readonly gcMajorCount: number;
  readonly gcTotalDurationMs: number;
  readonly peakRssMB: number;
}> {
  // Small warmup batch
  await Promise.all(
    Array.from({ length: Math.min(6, concurrency) }, async () => {
      const res = await fetch(url);
      await res.arrayBuffer();
    }),
  );

  let gcMinorCount = 0;
  let gcMajorCount = 0;
  let gcTotalDurationMs = 0;
  const gcObserver = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      const kind = (entry as unknown as { detail?: { kind?: number } }).detail?.kind;
      if (kind === constants.NODE_PERFORMANCE_GC_MINOR) {
        gcMinorCount++;
      }
      if (kind === constants.NODE_PERFORMANCE_GC_MAJOR) {
        gcMajorCount++;
      }
      gcTotalDurationMs += entry.duration;
    }
  });
  gcObserver.observe({ entryTypes: ['gc'] });

  let peakRssBytes = process.memoryUsage.rss();
  const latencies: number[] = [];
  let nextIdx = 0;
  const started = performance.now();

  const worker = async (): Promise<void> => {
    while (true) {
      const idx = nextIdx++;
      if (idx >= totalRequests) {
        return;
      }
      const reqStart = performance.now();
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Unexpected HTTP ${String(res.status)} on ${url}`);
      }
      await res.arrayBuffer();
      latencies.push(performance.now() - reqStart);
      const curRss = process.memoryUsage.rss();
      if (curRss > peakRssBytes) {
        peakRssBytes = curRss;
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const elapsedMs = performance.now() - started;

  for (const entry of gcObserver.takeRecords()) {
    const kind = (entry as unknown as { detail?: { kind?: number } }).detail?.kind;
    if (kind === constants.NODE_PERFORMANCE_GC_MINOR) {
      gcMinorCount++;
    }
    if (kind === constants.NODE_PERFORMANCE_GC_MAJOR) {
      gcMajorCount++;
    }
    gcTotalDurationMs += entry.duration;
  }
  gcObserver.disconnect();

  latencies.sort((a, b) => a - b);
  return {
    label,
    totalRequests,
    concurrency,
    elapsedMs: Number(elapsedMs.toFixed(1)),
    reqPerSec: Number(((totalRequests / elapsedMs) * 1000).toFixed(1)),
    p50Ms: Number(percentile(latencies, 50).toFixed(1)),
    p95Ms: Number(percentile(latencies, 95).toFixed(1)),
    p99Ms: Number(percentile(latencies, 99).toFixed(1)),
    gcMinorCount,
    gcMajorCount,
    gcTotalDurationMs: Number(gcTotalDurationMs.toFixed(2)),
    peakRssMB: Number((peakRssBytes / (1024 * 1024)).toFixed(1)),
  };
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const scale = parseScaleArg(argv);
  const profile = parseProfileArg(argv);
  const count = BENCH_CONFIG.scales[scale];
  const minTotal = BENCH_CONFIG.minTotalCentsFilter;
  const takeLimit = BENCH_CONFIG.takeLimit;
  const batchSize = BENCH_CONFIG.pgCursorBatchSize;

  const pool = createPgPool();
  pool.options.max = 10;
  const pgJs = postgres(BENCH_CONFIG.defaultPgUrl, {
    max: 10,
    types: {
      bigint: {
        to: 20,
        from: [20],
        parse: (x: string) => Number(x),
        serialize: (x: number) => String(x),
      },
    },
  });

  const server = http.createServer(async (req, res) => {
    try {
      let dtos: readonly OrderEventDto[];
      if (req.url === '/eager') {
        const result = await pool.query<OrderEventRow>('SELECT * FROM order_events ORDER BY id ASC');
        dtos = result.rows
          .filter((r) => r.is_priority && r.total_cents > minTotal)
          .slice(0, takeLimit)
          .map((r) => ({ id: r.id, code: r.order_code, country: r.country_code, netCents: r.total_cents, risk: r.risk_score }));
      } else if (req.url === '/pg-cursor') {
        const stream = streamPostgresWithCursor(pool, 'SELECT * FROM order_events ORDER BY id ASC', [], batchSize);
        dtos = await async$(stream)
          .where((r) => r.is_priority && r.total_cents > minTotal)
          .select((r) => ({ id: r.id, code: r.order_code, country: r.country_code, netCents: r.total_cents, risk: r.risk_score }))
          .take(takeLimit)
          .toArray();
      } else if (req.url === '/postgres-js') {
        async function* yieldRows(): AsyncGenerator<OrderEventRow> {
          const cursor = pgJs<OrderEventRow[]>`SELECT * FROM order_events ORDER BY id ASC`.cursor(batchSize);
          for await (const batch of cursor) {
            for (let i = 0; i < batch.length; i++) {
              yield batch[i]!;
            }
          }
        }
        dtos = await async$(yieldRows())
          .where((r) => r.is_priority && r.total_cents > minTotal)
          .select((r) => ({ id: r.id, code: r.order_code, country: r.country_code, netCents: r.total_cents, risk: r.risk_score }))
          .take(takeLimit)
          .toArray();
      } else {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
      const body = JSON.stringify(dtos);
      res.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) });
      res.end(body);
    } catch (err) {
      res.statusCode = 500;
      res.end(String(err));
    }
  });

  try {
    await seedPostgresDb(pool, count, profile);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    if (addr === null || typeof addr === 'string') {
      throw new Error('Failed to bind local HTTP server');
    }
    const base = `http://127.0.0.1:${String(addr.port)}`;
    console.log(`Concurrent HTTP + PostgreSQL 17 (scale=${scale}, N=${String(count)}, 60 reqs @ concurrency=10)`);

    const reports = [
      await runLoadScenario('HTTP /eager (pg query + slice 50)', `${base}/eager`, 60, 10),
      await runLoadScenario('HTTP /pg-cursor + @nodelinq/async take(50)', `${base}/pg-cursor`, 60, 10),
      await runLoadScenario('HTTP /postgres.js cursor + @nodelinq/async take(50)', `${base}/postgres-js`, 60, 10),
    ];

    console.table(reports);
    mkdirSync(BENCH_CONFIG.defaultReportsDir, { recursive: true });
    const outPath = join(BENCH_CONFIG.defaultReportsDir, `pg-concurrent-${scale}.json`);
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
          reports,
        },
        null,
        2,
      ),
      'utf8',
    );
    console.log(`Saved concurrent HTTP report to ${outPath}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pgJs.end({ timeout: 2 });
    await pool.end();
  }
}

await main();
