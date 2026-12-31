/**
 * SQLite (node:sqlite) repository powered by @nodelinq/queryable (standalone compiler +
 * ./kysely + ./drizzle structural adapters) and @nodelinq/async (asyncFromBatches hydration).
 * Switchable to PostgreSQL via CLEARFLOW_DB=postgres (uses the exact same QueryPlanIR).
 */

import '@nodelinq/async/register';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { asyncFromBatches } from '@nodelinq/async';
import { $ } from '@nodelinq/core';
import { assertSafeIdentifier, compileQueryPlan, queryable } from '@nodelinq/queryable';
import { toDrizzleQuery, type DrizzleOperators } from '@nodelinq/queryable/drizzle';
import { toKyselyQuery } from '@nodelinq/queryable/kysely';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  like,
  lt,
  lte,
  ne,
  not,
  notInArray,
  or,
  sql,
  between,
} from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/sqlite-proxy';
import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import {
  Kysely,
  SqliteAdapter,
  SqliteIntrospector,
  SqliteQueryCompiler,
  type DatabaseConnection,
  type Dialect,
  type Driver,
  type QueryResult,
} from 'kysely';
import type {
  AnalyticsCountryRow,
  ClearedOrderRecord,
  DbOrderRow,
  DecisionPatchRequest,
  DecisionPatchResult,
} from '../../shared/contracts.ts';
import { ExecutionSource, type OrderStatusKind, type TriageDecisionKind } from '../../shared/config.ts';

const ORDERS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS cleared_orders (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  country TEXT NOT NULL,
  currency TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  usd_cents INTEGER NOT NULL,
  fee_cents INTEGER NOT NULL,
  risk_score REAL NOT NULL,
  margin_score REAL NOT NULL,
  status TEXT NOT NULL,
  decision TEXT NOT NULL,
  rank TEXT NOT NULL,
  note TEXT NOT NULL,
  scan_flags TEXT NOT NULL,
  auth_code TEXT NOT NULL,
  used_fallback INTEGER NOT NULL,
  version INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  created_at_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_co_status_risk ON cleared_orders (status, risk_score DESC);
CREATE INDEX IF NOT EXISTS idx_co_country ON cleared_orders (country);
`;

const ordersDrizzleTable = sqliteTable('cleared_orders', {
  id: text('id').primaryKey(),
  merchant_id: text('merchant_id').notNull(),
  customer_name: text('customer_name').notNull(),
  country: text('country').notNull(),
  currency: text('currency').notNull(),
  amount_cents: integer('amount_cents').notNull(),
  usd_cents: integer('usd_cents').notNull(),
  fee_cents: integer('fee_cents').notNull(),
  risk_score: real('risk_score').notNull(),
  margin_score: real('margin_score').notNull(),
  status: text('status').notNull(),
  decision: text('decision').notNull(),
  rank: text('rank').notNull(),
  note: text('note').notNull(),
  scan_flags: text('scan_flags').notNull(),
  auth_code: text('auth_code').notNull(),
  used_fallback: integer('used_fallback').notNull(),
  version: integer('version').notNull(),
  updated_at_ms: integer('updated_at_ms').notNull(),
  created_at_ms: integer('created_at_ms').notNull(),
});

const drizzleOps: DrizzleOperators = {
  and: (...conds) => and(...(conds as Parameters<typeof and>)),
  or: (...conds) => or(...(conds as Parameters<typeof or>)),
  not: (c) => not(c as Parameters<typeof not>[0]),
  eq: (c, v) => eq(c as Parameters<typeof eq>[0], v),
  ne: (c, v) => ne(c as Parameters<typeof ne>[0], v),
  gt: (c, v) => gt(c as Parameters<typeof gt>[0], v),
  gte: (c, v) => gte(c as Parameters<typeof gte>[0], v),
  lt: (c, v) => lt(c as Parameters<typeof lt>[0], v),
  lte: (c, v) => lte(c as Parameters<typeof lte>[0], v),
  inArray: (c, vs) => inArray(c as Parameters<typeof inArray>[0], vs),
  notInArray: (c, vs) => notInArray(c as Parameters<typeof notInArray>[0], vs),
  isNull: (c) => isNull(c as Parameters<typeof isNull>[0]),
  isNotNull: (c) => isNotNull(c as Parameters<typeof isNotNull>[0]),
  like: (c, p) => like(c as Parameters<typeof like>[0], p),
  between: (c, lo, hi) => between(c as Parameters<typeof between>[0], lo, hi),
  asc: (c) => asc(c as Parameters<typeof asc>[0]),
  desc: (c) => desc(c as Parameters<typeof desc>[0]),
  sql: (strings, ...values) => sql(strings, ...values),
};

interface KyselyDbSchema {
  cleared_orders: DbOrderRow;
}

function createNodeSqliteDialect(db: DatabaseSync): Dialect {
  const connection: DatabaseConnection = {
    async executeQuery<R>(compiledQuery: { readonly sql: string; readonly parameters: readonly unknown[] }): Promise<QueryResult<R>> {
      const stmt = db.prepare(compiledQuery.sql);
      const rows = stmt.all(...(compiledQuery.parameters as SQLInputValue[])) as R[];
      return { rows };
    },
    async *streamQuery<R>() {
      throw new Error('Use asyncFromBatches() for cursor streaming on node:sqlite.');
      yield undefined as unknown as R;
    },
  };

  const driver: Driver = {
    init: async () => undefined,
    acquireConnection: async () => connection,
    beginTransaction: async () => undefined,
    commitTransaction: async () => undefined,
    rollbackTransaction: async () => undefined,
    releaseConnection: async () => undefined,
    destroy: async () => undefined,
  };

  return {
    createAdapter: () => new SqliteAdapter(),
    createDriver: () => driver,
    createIntrospector: (kyselyDb) => new SqliteIntrospector(kyselyDb),
    createQueryCompiler: () => new SqliteQueryCompiler(),
  };
}

/** Map flat SQLite/PostgreSQL row to domain ClearedOrderRecord. */
export function mapDbRowToRecord(row: DbOrderRow): ClearedOrderRecord {
  const parsedFlags = row.scan_flags ? row.scan_flags.split(',').filter(Boolean) : [];
  return {
    id: row.id,
    merchantId: row.merchant_id,
    customerName: row.customer_name,
    country: row.country,
    currency: row.currency,
    amountCents: row.amount_cents,
    usdCents: row.usd_cents,
    feeCents: row.fee_cents,
    riskScore: row.risk_score,
    marginScore: row.margin_score,
    status: row.status as OrderStatusKind,
    decision: row.decision as TriageDecisionKind,
    rank: row.rank,
    note: row.note,
    scanFlags: parsedFlags,
    authCode: row.auth_code,
    executionSource: row.used_fallback === 1 ? ExecutionSource.LocalFallback : ExecutionSource.Partner,
    version: row.version,
    updatedAtMs: row.updated_at_ms,
    createdAtMs: row.created_at_ms,
  };
}

export interface StorageRepo {
  readonly dialect: 'sqlite' | 'postgres';
  upsertBatch(records: readonly ClearedOrderRecord[]): void;
  getById(id: string): ClearedOrderRecord | undefined;
  countTotal(): number;
  hydrateTriageRecords(batchSize?: number): Promise<readonly ClearedOrderRecord[]>;
  queryHighRiskViaKysely(minRisk: number, limit: number): Promise<readonly ClearedOrderRecord[]>;
  queryCountryAnalyticsViaDrizzle(): Promise<readonly AnalyticsCountryRow[]>;
  inspectCompiledSql(minRisk: number, country?: string): { readonly sqlite: string; readonly postgres: string };
  applyDecisionWithOptimisticLock(patch: DecisionPatchRequest, nowMs: number): DecisionPatchResult;
  updateRank(id: string, nextRank: string, nowMs: number): ClearedOrderRecord | undefined;
  close(): void;
}

/** Open ClearFlow SQLite repository wired with Kysely, Drizzle, and @nodelinq/queryable. */
export function openStorageRepo(dbPath = ':memory:'): StorageRepo {
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
  db.exec(ORDERS_TABLE_SQL);

  const kyselyDb = new Kysely<KyselyDbSchema>({
    dialect: createNodeSqliteDialect(db),
  });

  const drizzleDb = drizzle(async (query, params, method) => {
    const stmt = db.prepare(query);
    if (method === 'all' || method === 'values') {
      const rows = stmt.all(...(params as SQLInputValue[])) as Array<Record<string, unknown>>;
      return { rows: rows.map((r) => Object.values(r)) };
    }
    if (method === 'get') {
      const row = stmt.get(...(params as SQLInputValue[])) as Record<string, unknown> | undefined;
      return { rows: row ? [Object.values(row)] : [] };
    }
    stmt.run(...(params as SQLInputValue[]));
    return { rows: [] };
  });

  const upsertStmt = db.prepare(`
    INSERT INTO cleared_orders (
      id, merchant_id, customer_name, country, currency, amount_cents, usd_cents, fee_cents,
      risk_score, margin_score, status, decision, rank, note, scan_flags, auth_code,
      used_fallback, version, updated_at_ms, created_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      risk_score = excluded.risk_score,
      margin_score = excluded.margin_score,
      status = excluded.status,
      decision = excluded.decision,
      rank = excluded.rank,
      note = excluded.note,
      auth_code = excluded.auth_code,
      used_fallback = excluded.used_fallback,
      version = excluded.version,
      updated_at_ms = excluded.updated_at_ms
  `);

  const selectByIdStmt = db.prepare('SELECT * FROM cleared_orders WHERE id = ?');
  const countStmt = db.prepare('SELECT COUNT(*) AS cnt FROM cleared_orders');
  const updateRankStmt = db.prepare('UPDATE cleared_orders SET rank = ?, updated_at_ms = ? WHERE id = ?');
  const updateDecisionStmt = db.prepare(`
    UPDATE cleared_orders
    SET status = ?, decision = ?, note = ?, rank = ?, version = ?, updated_at_ms = ?
    WHERE id = ? AND version = ?
  `);
  const pageStmt = db.prepare(
    'SELECT * FROM cleared_orders WHERE status IN (\'review\', \'flagged\', \'blocked\', \'pending\') ORDER BY risk_score DESC LIMIT ? OFFSET ?',
  );

  const safeTable = assertSafeIdentifier('cleared_orders');

  return {
    dialect: 'sqlite',
    upsertBatch(records: readonly ClearedOrderRecord[]): void {
      if (records.length === 0) return;
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const r of records) {
          upsertStmt.run(
            r.id,
            r.merchantId,
            r.customerName,
            r.country,
            r.currency,
            r.amountCents,
            r.usdCents,
            r.feeCents,
            r.riskScore,
            r.marginScore,
            r.status,
            r.decision,
            r.rank,
            r.note,
            r.scanFlags.join(','),
            r.authCode,
            r.executionSource === ExecutionSource.LocalFallback ? 1 : 0,
            r.version,
            r.updatedAtMs,
            r.createdAtMs,
          );
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
    getById(id: string): ClearedOrderRecord | undefined {
      const row = selectByIdStmt.get(id) as DbOrderRow | undefined;
      return row ? mapDbRowToRecord(row) : undefined;
    },
    countTotal(): number {
      const row = countStmt.get() as { readonly cnt: number } | undefined;
      return Number(row?.cnt ?? 0);
    },
    async hydrateTriageRecords(batchSize = 100): Promise<readonly ClearedOrderRecord[]> {
      async function* cursorBatches(): AsyncGenerator<DbOrderRow[]> {
        let offset = 0;
        while (true) {
          const rows = pageStmt.all(batchSize, offset) as unknown as DbOrderRow[];
          if (rows.length === 0) break;
          yield rows;
          if (rows.length < batchSize) break;
          offset += rows.length;
        }
      }

      return asyncFromBatches(cursorBatches(), { batchSize })
        .select((row) => mapDbRowToRecord(row))
        .to(Array);
    },
    async queryHighRiskViaKysely(minRisk: number, limit: number): Promise<readonly ClearedOrderRecord[]> {
      const plan = queryable<DbOrderRow>(safeTable)
        .where((r) => r.risk_score.gte(minRisk))
        .orderByDescending((r) => r.risk_score)
        .take(limit);

      const q = toKyselyQuery(kyselyDb as unknown as Parameters<typeof toKyselyQuery>[0], plan);
      const rows = (await q.execute()) as DbOrderRow[];
      return $(rows).select((r) => mapDbRowToRecord(r)).$;
    },
    async queryCountryAnalyticsViaDrizzle(): Promise<readonly AnalyticsCountryRow[]> {
      const plan = queryable<DbOrderRow>(safeTable)
        .where((r) => r.usd_cents.gt(0))
        .groupBy((r) => [r.country])
        .aggregate((r, agg) => ({
          country: r.country,
          orderCount: agg.count(r.id),
          totalUsdCents: agg.sum(r.usd_cents),
          maxRisk: agg.max(r.risk_score),
        }));

      const q = toDrizzleQuery(
        drizzleDb as unknown as Parameters<typeof toDrizzleQuery>[0],
        ordersDrizzleTable as unknown as Record<string, unknown>,
        plan,
        drizzleOps,
      );
      const rows = (await q.execute?.()) as Array<{
        readonly country: string;
        readonly orderCount: number;
        readonly totalUsdCents: number;
        readonly maxRisk: number;
      }>;
      return $(rows ?? [])
        .orderByDescending((r) => Number(r.totalUsdCents ?? 0))
        .select((r) => ({
          country: String(r.country),
          orderCount: Number(r.orderCount ?? 0),
          totalUsdCents: Number(r.totalUsdCents ?? 0),
          maxRisk: Number(Number(r.maxRisk ?? 0).toFixed(4)),
        }))
        .$;
    },
    inspectCompiledSql(minRisk: number, country?: string) {
      let plan = queryable<DbOrderRow>(safeTable)
        .where((r) => r.risk_score.gte(minRisk));
      if (country && country !== 'ALL') {
        const target = country.toUpperCase();
        plan = plan.where((r) => r.country.eq(target));
      }
      const ordered = plan.orderByDescending((r) => r.risk_score).take(50);
      const ir = ordered.toIR();
      return {
        sqlite: compileQueryPlan(ir, 'sqlite').sql,
        postgres: compileQueryPlan(ir, 'postgres').sql,
      };
    },
    applyDecisionWithOptimisticLock(patch: DecisionPatchRequest, nowMs: number): DecisionPatchResult {
      const existing = selectByIdStmt.get(patch.id) as DbOrderRow | undefined;
      if (!existing) {
        return {
          kind: 'err',
          id: patch.id,
          httpStatus: 404,
          error: `Order ${patch.id} not found`,
        };
      }
      if (existing.version !== patch.expectedVersion) {
        return {
          kind: 'err',
          id: patch.id,
          httpStatus: 409,
          error: `Version conflict: expected ${String(patch.expectedVersion)}, server has ${String(existing.version)}`,
          record: mapDbRowToRecord(existing),
        };
      }

      const nextStatus = patch.status ?? (existing.status as OrderStatusKind);
      const nextDecision = patch.decision ?? (existing.decision as TriageDecisionKind);
      const nextNote = patch.note ?? existing.note;
      const nextRank = patch.rank ?? existing.rank;
      const nextVersion = existing.version + 1;

      updateDecisionStmt.run(nextStatus, nextDecision, nextNote, nextRank, nextVersion, nowMs, patch.id, patch.expectedVersion);

      const updated = selectByIdStmt.get(patch.id) as unknown as DbOrderRow;
      return {
        kind: 'ok',
        id: patch.id,
        httpStatus: 200,
        record: mapDbRowToRecord(updated),
      };
    },
    updateRank(id: string, nextRank: string, nowMs: number): ClearedOrderRecord | undefined {
      const info = updateRankStmt.run(nextRank, nowMs, id);
      if (info.changes === 0) return undefined;
      const row = selectByIdStmt.get(id) as DbOrderRow | undefined;
      return row ? mapDbRowToRecord(row) : undefined;
    },
    close(): void {
      void kyselyDb.destroy();
      db.close();
    },
  };
}
