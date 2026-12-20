/**
 * Canonical constants, domain distributions, SQL DDLs, and aligned PRAGMAs
 * shared across SQLite, PostgreSQL, Kysely, Drizzle, and telemetry runners.
 */

import { join, resolve } from 'node:path';
import type { ScaleName } from './contracts.ts';

/** Core deterministic seed, scale sizes, and workload thresholds. */
export const BENCH_CONFIG = Object.freeze({
  baseSeed: 20261220,
  refDateIso: '2026-01-01T00:00:00.000Z',
  scales: Object.freeze({
    s: 2_000,
    m: 20_000,
    l: 100_000,
  }) satisfies Record<ScaleName, number>,
  defaultScale: 's' as ScaleName,
  defaultProfile: 'standard' as const,
  defaultDbPath: resolve(process.cwd(), 'data', 'order_events.sqlite'),
  defaultReportsDir: resolve(process.cwd(), 'reports'),
  defaultPgUrl: process.env.DATABASE_URL ?? 'postgres://bench:bench_password@127.0.0.1:54329/nodelinq_bench',
  minTotalCentsFilter: 25_000,
  maxRiskFilter: 0.85,
  takeLimit: 50,
  batchSize: 256,
  samplingIntervalBytes: 4096,
  pgUnnestBatchSize: 5_000,
  pgCursorBatchSize: 1_000,
  dataDir: join(process.cwd(), 'data'),
});

/** Closed-set categorical distributions for deterministic generation. */
export const DOMAIN_VALUES = Object.freeze({
  statuses: ['pending', 'paid', 'shipped', 'delivered', 'cancelled', 'refunded'] as const,
  channels: ['web', 'ios', 'android', 'api', 'pos'] as const,
  currencies: ['USD', 'EUR', 'UAH', 'GBP', 'PLN'] as const,
  countries: [
    'UA', 'US', 'DE', 'GB', 'PL', 'FR', 'ES', 'IT', 'NL', 'SE',
    'NO', 'DK', 'FI', 'CH', 'AT', 'CZ', 'RO', 'CA', 'JP', 'AU',
  ] as const,
  utmSources: ['direct', 'search', 'newsletter', 'partner', 'social'] as const,
  tags: ['vip', 'express', 'gift', 'b2b', 'promo', 'repeat', 'verified', 'intl'] as const,
});

/** Complete 20-column list for order_events. */
export const ALL_COLUMNS = [
  'id',
  'tenant_id',
  'customer_id',
  'order_code',
  'status',
  'channel',
  'currency',
  'country_code',
  'subtotal_cents',
  'tax_cents',
  'discount_cents',
  'total_cents',
  'item_count',
  'risk_score',
  'is_priority',
  'is_archived',
  'notes',
  'metadata',
  'created_at',
  'updated_at',
] as const;

/** Light 5-column subset omitting `notes` and `metadata` (W4 pushdown workload). */
export const LIGHT_COLUMNS = [
  'id',
  'country_code',
  'status',
  'total_cents',
  'risk_score',
] as const;

/** SQLite PRAGMAs aligning performance & durability across drivers. */
export const SQLITE_PRAGMAS = [
  'PRAGMA journal_mode = WAL;',
  'PRAGMA synchronous = NORMAL;',
  'PRAGMA cache_size = -64000;',
  'PRAGMA temp_store = MEMORY;',
  'PRAGMA mmap_size = 268435456;',
  'PRAGMA busy_timeout = 5000;',
  'PRAGMA foreign_keys = ON;',
] as const;

/** SQLite DDL for the 20-column `order_events` table and secondary indexes. */
export const SQLITE_DDL = Object.freeze({
  drop: 'DROP TABLE IF EXISTS order_events;',
  createTable: `
    CREATE TABLE order_events (
      id INTEGER PRIMARY KEY,
      tenant_id INTEGER NOT NULL,
      customer_id INTEGER NOT NULL,
      order_code TEXT UNIQUE NOT NULL,
      status TEXT NOT NULL,
      channel TEXT NOT NULL,
      currency TEXT NOT NULL,
      country_code TEXT NOT NULL,
      subtotal_cents INTEGER NOT NULL,
      tax_cents INTEGER NOT NULL,
      discount_cents INTEGER NOT NULL,
      total_cents INTEGER NOT NULL,
      item_count INTEGER NOT NULL,
      risk_score REAL NOT NULL,
      is_priority INTEGER NOT NULL,
      is_archived INTEGER NOT NULL,
      notes TEXT,
      metadata TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `,
  createIndexes: [
    'CREATE INDEX idx_oe_tenant ON order_events (tenant_id);',
    'CREATE INDEX idx_oe_customer ON order_events (customer_id);',
    'CREATE INDEX idx_oe_status ON order_events (status);',
    'CREATE INDEX idx_oe_total ON order_events (total_cents);',
    'CREATE INDEX idx_oe_created ON order_events (created_at);',
  ] as const,
});

/** PostgreSQL DDL for the 20-column `order_events` table and secondary indexes. */
export const PG_DDL = Object.freeze({
  drop: 'DROP TABLE IF EXISTS order_events;',
  createTable: `
    CREATE TABLE order_events (
      id BIGINT PRIMARY KEY,
      tenant_id INTEGER NOT NULL,
      customer_id INTEGER NOT NULL,
      order_code VARCHAR(32) UNIQUE NOT NULL,
      status VARCHAR(16) NOT NULL,
      channel VARCHAR(12) NOT NULL,
      currency CHAR(3) NOT NULL,
      country_code CHAR(2) NOT NULL,
      subtotal_cents BIGINT NOT NULL,
      tax_cents INTEGER NOT NULL,
      discount_cents INTEGER NOT NULL,
      total_cents BIGINT NOT NULL,
      item_count SMALLINT NOT NULL,
      risk_score DOUBLE PRECISION NOT NULL,
      is_priority BOOLEAN NOT NULL,
      is_archived BOOLEAN NOT NULL,
      notes TEXT,
      metadata JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL
    );
  `,
  createIndexes: [
    'CREATE INDEX idx_oe_tenant ON order_events (tenant_id);',
    'CREATE INDEX idx_oe_customer ON order_events (customer_id);',
    'CREATE INDEX idx_oe_status ON order_events (status);',
    'CREATE INDEX idx_oe_total ON order_events (total_cents);',
    'CREATE INDEX idx_oe_created ON order_events (created_at);',
  ] as const,
});
