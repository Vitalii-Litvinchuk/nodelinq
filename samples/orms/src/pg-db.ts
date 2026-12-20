/**
 * PostgreSQL pool, batched UNNEST bulk seeder (bypassing the 65,535 parameter
 * wire limit), VACUUM (FREEZE, ANALYZE) + pg_prewarm hygiene, and pg-cursor
 * streaming helper with guaranteed cursor/client cleanup.
 */

import pg from 'pg';
import Cursor from 'pg-cursor';
import { BENCH_CONFIG, PG_DDL } from './config.ts';
import type { DatasetProfile, OrderEventRow } from './contracts.ts';
import { generateOrderEvents } from './dataset.ts';

// Parse BIGINT (OID 20) as JS number so driver comparisons match SQLite semantics.
pg.types.setTypeParser(20, (val: string) => Number(val));

/** Create a PostgreSQL connection pool configured for benchmark runs. */
export function createPgPool(connectionString: string = BENCH_CONFIG.defaultPgUrl): pg.Pool {
  return new pg.Pool({ connectionString, max: 4 });
}

/**
 * Recreate `order_events`, bulk-load via UNNEST column arrays (20 parameters
 * per batch regardless of batch size), build indexes afterward, freeze tuples
 * for stable Visibility Map / hint bits, and optionally warm shared_buffers.
 */
export async function seedPostgresDb(
  pool: pg.Pool,
  count: number,
  profile: DatasetProfile = BENCH_CONFIG.defaultProfile,
): Promise<{ readonly inserted: number; readonly elapsedMs: number }> {
  const started = performance.now();
  const client = await pool.connect();
  try {
    await client.query(PG_DDL.drop);
    await client.query(PG_DDL.createTable);

    const batchSize = BENCH_CONFIG.pgUnnestBatchSize;
    const cols: unknown[][] = Array.from({ length: 20 }, () => []);
    const flush = async (): Promise<void> => {
      if (cols[0]!.length === 0) {
        return;
      }
      await client.query(
        `INSERT INTO order_events (
          id, tenant_id, customer_id, order_code, status, channel, currency, country_code,
          subtotal_cents, tax_cents, discount_cents, total_cents, item_count, risk_score,
          is_priority, is_archived, notes, metadata, created_at, updated_at
        )
        SELECT * FROM UNNEST(
          $1::bigint[], $2::int[], $3::int[], $4::varchar[], $5::varchar[], $6::varchar[],
          $7::char(3)[], $8::char(2)[], $9::bigint[], $10::int[], $11::int[], $12::bigint[],
          $13::smallint[], $14::double precision[], $15::boolean[], $16::boolean[],
          $17::text[], $18::jsonb[], $19::timestamptz[], $20::timestamptz[]
        )`,
        cols,
      );
      for (const c of cols) {
        c.length = 0;
      }
    };

    for (const row of generateOrderEvents(count, profile)) {
      cols[0]!.push(row.id);
      cols[1]!.push(row.tenant_id);
      cols[2]!.push(row.customer_id);
      cols[3]!.push(row.order_code);
      cols[4]!.push(row.status);
      cols[5]!.push(row.channel);
      cols[6]!.push(row.currency);
      cols[7]!.push(row.country_code);
      cols[8]!.push(row.subtotal_cents);
      cols[9]!.push(row.tax_cents);
      cols[10]!.push(row.discount_cents);
      cols[11]!.push(row.total_cents);
      cols[12]!.push(row.item_count);
      cols[13]!.push(row.risk_score);
      cols[14]!.push(row.is_priority);
      cols[15]!.push(row.is_archived);
      cols[16]!.push(row.notes);
      cols[17]!.push(JSON.stringify(row.metadata));
      cols[18]!.push(row.created_at.toISOString());
      cols[19]!.push(row.updated_at.toISOString());
      if (cols[0]!.length >= batchSize) {
        await flush();
      }
    }
    await flush();

    for (const idxSql of PG_DDL.createIndexes) {
      await client.query(idxSql);
    }
    await client.query('VACUUM (FREEZE, ANALYZE) order_events;');
    try {
      await client.query('CREATE EXTENSION IF NOT EXISTS pg_prewarm;');
      await client.query("SELECT pg_prewarm('order_events');");
    } catch {
      // Optional extension may be unavailable in minimal PostgreSQL installs.
    }
  } finally {
    client.release();
  }
  return { inserted: count, elapsedMs: Number((performance.now() - started).toFixed(2)) };
}

/** Stream rows from PostgreSQL via `pg-cursor`, always closing the cursor in `finally`. */
export async function* streamPostgresWithCursor(
  pool: pg.Pool,
  sql: string,
  params: readonly unknown[],
  batchSize: number = BENCH_CONFIG.pgCursorBatchSize,
): AsyncGenerator<OrderEventRow> {
  const client = await pool.connect();
  const cursor = client.query(new Cursor(sql, params as unknown[]));
  try {
    while (true) {
      const rows = (await cursor.read(batchSize)) as unknown as OrderEventRow[];
      if (rows.length === 0) {
        return;
      }
      for (let i = 0; i < rows.length; i++) {
        yield rows[i] as OrderEventRow;
      }
    }
  } finally {
    await cursor.close();
    client.release();
  }
}

/** Read parity control totals from PostgreSQL. */
export async function getPostgresControlTotals(pool: pg.Pool): Promise<{ readonly count: number; readonly totalCents: number }> {
  const res = await pool.query<{ cnt: number; sum_total: number }>(
    'SELECT COUNT(*)::int AS cnt, COALESCE(SUM(total_cents), 0)::bigint AS sum_total FROM order_events',
  );
  const row = res.rows[0]!;
  return { count: Number(row.cnt), totalCents: Number(row.sum_total) };
}
