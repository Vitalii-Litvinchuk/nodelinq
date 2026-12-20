/**
 * CLI seeder for SQLite (`node:sqlite`) and optional PostgreSQL (`--pg`).
 * Usage:
 *   node dist/seed-cli.js --scale=s --profile=standard
 *   node dist/seed-cli.js --scale=m --profile=toast --pg
 */

import { BENCH_CONFIG } from './config.ts';
import { computeDatasetDigest } from './dataset.ts';
import { createPgPool, getPostgresControlTotals, seedPostgresDb } from './pg-db.ts';
import { getSqliteControlTotals, openSqliteDb, seedSqliteDb } from './sqlite-db.ts';
import { parseProfileArg, parseScaleArg } from './workloads.ts';

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const scale = parseScaleArg(argv);
  const profile = parseProfileArg(argv);
  const usePg = argv.includes('--pg');
  const count = BENCH_CONFIG.scales[scale];

  const prefixCount = Math.min(count, BENCH_CONFIG.scales.s);
  const prefixDigest = computeDatasetDigest(prefixCount, profile);
  console.log(`Dataset: scale=${scale} (${String(count)} rows), profile=${profile}, prefix(${String(prefixCount)}) sha256=${prefixDigest.slice(0, 16)}...`);

  if (usePg) {
    const pool = createPgPool();
    try {
      const stats = await seedPostgresDb(pool, count, profile);
      const totals = await getPostgresControlTotals(pool);
      console.log(`PostgreSQL seeded ${String(stats.inserted)} rows in ${String(stats.elapsedMs)}ms | totals:`, totals);
    } finally {
      await pool.end();
    }
    return;
  }

  const db = openSqliteDb();
  try {
    const stats = seedSqliteDb(db, count, profile);
    const totals = getSqliteControlTotals(db);
    console.log(`SQLite seeded ${String(stats.inserted)} rows in ${String(stats.elapsedMs)}ms | totals:`, totals);
  } finally {
    db.close();
  }
}

await main();
