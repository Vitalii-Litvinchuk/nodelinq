/**
 * Built-in `node:sqlite` (DatabaseSync) setup, aligned PRAGMAs, and fast
 * single-transaction bulk seeding for the 20-column `order_events` table.
 */

import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { BENCH_CONFIG, SQLITE_DDL, SQLITE_PRAGMAS } from './config.ts';
import type { DatasetProfile, OrderEventMetadata, OrderEventRow, RawSqliteOrderEventRow } from './contracts.ts';
import { generateOrderEvents } from './dataset.ts';

/** Open a `node:sqlite` database and apply aligned benchmark PRAGMAs. */
export function openSqliteDb(dbPath: string = BENCH_CONFIG.defaultDbPath): DatabaseSync {
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  for (const pragma of SQLITE_PRAGMAS) {
    db.exec(pragma);
  }
  return db;
}

/**
 * Recreate `order_events`, load `count` rows inside one transaction via a
 * prepared statement, build secondary indexes afterward, and run ANALYZE.
 */
export function seedSqliteDb(
  db: DatabaseSync,
  count: number,
  profile: DatasetProfile = BENCH_CONFIG.defaultProfile,
): { readonly inserted: number; readonly elapsedMs: number } {
  const started = performance.now();
  db.exec(SQLITE_DDL.drop);
  db.exec(SQLITE_DDL.createTable);

  const insert = db.prepare(`
    INSERT INTO order_events (
      id, tenant_id, customer_id, order_code, status, channel, currency, country_code,
      subtotal_cents, tax_cents, discount_cents, total_cents, item_count, risk_score,
      is_priority, is_archived, notes, metadata, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec('BEGIN IMMEDIATE;');
  try {
    for (const row of generateOrderEvents(count, profile)) {
      insert.run(
        row.id,
        row.tenant_id,
        row.customer_id,
        row.order_code,
        row.status,
        row.channel,
        row.currency,
        row.country_code,
        row.subtotal_cents,
        row.tax_cents,
        row.discount_cents,
        row.total_cents,
        row.item_count,
        row.risk_score,
        row.is_priority ? 1 : 0,
        row.is_archived ? 1 : 0,
        row.notes,
        JSON.stringify(row.metadata),
        row.created_at.toISOString(),
        row.updated_at.toISOString(),
      );
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  for (const idxSql of SQLITE_DDL.createIndexes) {
    db.exec(idxSql);
  }
  db.exec('ANALYZE;');
  db.exec('PRAGMA optimize;');
  return { inserted: count, elapsedMs: Number((performance.now() - started).toFixed(2)) };
}

/** Decode a raw SQLite row into the canonical typed OrderEventRow. */
export function decodeSqliteRow(raw: RawSqliteOrderEventRow): OrderEventRow {
  return {
    id: raw.id,
    tenant_id: raw.tenant_id,
    customer_id: raw.customer_id,
    order_code: raw.order_code,
    status: raw.status,
    channel: raw.channel,
    currency: raw.currency,
    country_code: raw.country_code,
    subtotal_cents: raw.subtotal_cents,
    tax_cents: raw.tax_cents,
    discount_cents: raw.discount_cents,
    total_cents: raw.total_cents,
    item_count: raw.item_count,
    risk_score: raw.risk_score,
    is_priority: raw.is_priority === 1,
    is_archived: raw.is_archived === 1,
    notes: raw.notes,
    metadata: JSON.parse(raw.metadata) as OrderEventMetadata,
    created_at: new Date(raw.created_at),
    updated_at: new Date(raw.updated_at),
  };
}

/** Read parity control totals from SQLite. */
export function getSqliteControlTotals(db: DatabaseSync): { readonly count: number; readonly totalCents: number } {
  const row = db.prepare('SELECT COUNT(*) AS cnt, SUM(total_cents) AS sum_total FROM order_events').get() as {
    cnt: number;
    sum_total: number;
  };
  return { count: Number(row.cnt), totalCents: Number(row.sum_total ?? 0) };
}
