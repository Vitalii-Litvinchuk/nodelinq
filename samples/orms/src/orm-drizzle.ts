/**
 * Drizzle ORM schema definitions (SQLite & PostgreSQL), clients, and
 * Tier 2 streaming bridges (`.toSQL()` -> `node:sqlite .iterate()` / `pg-cursor`).
 */

import type { DatabaseSync } from 'node:sqlite';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { drizzle as drizzleSqliteProxy } from 'drizzle-orm/sqlite-proxy';
import {
  bigint,
  boolean,
  char,
  doublePrecision,
  integer as pgInteger,
  jsonb,
  pgTable,
  smallint,
  text as pgText,
  timestamp,
  varchar,
} from 'drizzle-orm/pg-core';
import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type pg from 'pg';
import type { OrderEventRow, RawSqliteOrderEventRow } from './contracts.ts';
import { streamPostgresWithCursor } from './pg-db.ts';

/** Drizzle SQLite schema for the 20-column `order_events` table. */
export const orderEventsSqlite = sqliteTable('order_events', {
  id: integer('id').primaryKey(),
  tenant_id: integer('tenant_id').notNull(),
  customer_id: integer('customer_id').notNull(),
  order_code: text('order_code').notNull().unique(),
  status: text('status').notNull(),
  channel: text('channel').notNull(),
  currency: text('currency').notNull(),
  country_code: text('country_code').notNull(),
  subtotal_cents: integer('subtotal_cents').notNull(),
  tax_cents: integer('tax_cents').notNull(),
  discount_cents: integer('discount_cents').notNull(),
  total_cents: integer('total_cents').notNull(),
  item_count: integer('item_count').notNull(),
  risk_score: real('risk_score').notNull(),
  is_priority: integer('is_priority').notNull(),
  is_archived: integer('is_archived').notNull(),
  notes: text('notes'),
  metadata: text('metadata').notNull(),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
});

/** Drizzle PostgreSQL schema for the 20-column `order_events` table. */
export const orderEventsPg = pgTable('order_events', {
  id: bigint('id', { mode: 'number' }).primaryKey(),
  tenant_id: pgInteger('tenant_id').notNull(),
  customer_id: pgInteger('customer_id').notNull(),
  order_code: varchar('order_code', { length: 32 }).notNull().unique(),
  status: varchar('status', { length: 16 }).notNull(),
  channel: varchar('channel', { length: 12 }).notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  country_code: char('country_code', { length: 2 }).notNull(),
  subtotal_cents: bigint('subtotal_cents', { mode: 'number' }).notNull(),
  tax_cents: pgInteger('tax_cents').notNull(),
  discount_cents: pgInteger('discount_cents').notNull(),
  total_cents: bigint('total_cents', { mode: 'number' }).notNull(),
  item_count: smallint('item_count').notNull(),
  risk_score: doublePrecision('risk_score').notNull(),
  is_priority: boolean('is_priority').notNull(),
  is_archived: boolean('is_archived').notNull(),
  notes: pgText('notes'),
  metadata: jsonb('metadata').notNull(),
  created_at: timestamp('created_at', { withTimezone: true }).notNull(),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull(),
});

/**
 * Create a Drizzle SQLite instance backed by Node.js 24 built-in `node:sqlite`
 * via `drizzle-orm/sqlite-proxy` (zero native dependencies, no better-sqlite3 required).
 */
export function createDrizzleSqlite(db: DatabaseSync) {
  return drizzleSqliteProxy(async (sql, params, method) => {
    const stmt = db.prepare(sql);
    const bound = params as (string | number | bigint | Uint8Array | null)[];
    if (method === 'run') {
      stmt.run(...bound);
      return { rows: [] };
    }
    stmt.setReturnArrays(true);
    if (method === 'get') {
      const row = stmt.get(...bound) as unknown[] | undefined;
      return { rows: (row ?? []) as never };
    }
    const rows = stmt.all(...bound) as unknown as unknown[][];
    return { rows };
  });
}

/** Create a Drizzle PostgreSQL instance backed by `pg.Pool`. */
export function createDrizzlePg(pool: pg.Pool) {
  return drizzlePg(pool);
}

/** Tier 2 bridge: stream a compiled Drizzle SQLite query via synchronous `node:sqlite .iterate()`. */
export function drizzleToSqliteIterate<T = RawSqliteOrderEventRow>(
  db: DatabaseSync,
  query: { toSQL(): { sql: string; params: unknown[] } },
): IterableIterator<T> {
  const { sql, params } = query.toSQL();
  const stmt = db.prepare(sql);
  return stmt.iterate(...(params as (string | number | bigint | Uint8Array | null)[])) as unknown as IterableIterator<T>;
}

/** Tier 2 bridge: stream a compiled Drizzle PostgreSQL query via `pg-cursor`. */
export function drizzleToPgCursor(
  pool: pg.Pool,
  query: { toSQL(): { sql: string; params: unknown[] } },
  batchSize?: number,
): AsyncGenerator<OrderEventRow> {
  const { sql, params } = query.toSQL();
  return streamPostgresWithCursor(pool, sql, params, batchSize);
}
