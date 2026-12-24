/**
 * Canonical workloads (W1, W2, W3, W4, W6) comparing:
 *   - Imperative `for` loop (V8 theoretical ceiling)
 *   - `Array.prototype` eager chain
 *   - Native ES2025 `Iterator Helpers`
 *   - Raw `node:sqlite` (`all()` and `iterate()`)
 *   - Kysely (raw, Tier 1 @nodelinq/core, Tier 2 @nodelinq/async stream, Tier 3 SQL pushdown)
 *   - Drizzle ORM (raw, Tier 1 @nodelinq/core, Tier 2 `.toSQL()` iterate bridge, Tier 3 SQL pushdown)
 */

import type { DatabaseSync } from 'node:sqlite';
import { $ } from '@nodelinq/core';
import { async$ } from '@nodelinq/async';
import { queryable } from '@nodelinq/queryable';
import { toDrizzleQuery, type DrizzleDatabaseLike, type DrizzleOperators } from '@nodelinq/queryable/drizzle';
import { toKyselyQuery, type KyselyDatabaseLike } from '@nodelinq/queryable/kysely';
import {
  and,
  asc,
  between,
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
  sql as dsql,
} from 'drizzle-orm';
import { BENCH_CONFIG } from './config.ts';
import type {
  AggregateSummary,
  DatasetProfile,
  GroupedCountrySummary,
  OrderEventDto,
  OrderEventLightRow,
  RawSqliteOrderEventRow,
  ScaleName,
} from './contracts.ts';
import { createDrizzleSqlite, drizzleToSqliteIterate, orderEventsSqlite } from './orm-drizzle.ts';
import { createKyselySqlite } from './orm-kysely.ts';

/** Named benchmark/parity workload entry. */
export interface WorkloadEntry {
  readonly name: string;
  readonly workload: 'W1' | 'W2' | 'W3' | 'W4' | 'W6';
  readonly run: () => Promise<unknown> | unknown;
}

const MIN_TOTAL = BENCH_CONFIG.minTotalCentsFilter;
const MAX_RISK = BENCH_CONFIG.maxRiskFilter;
const TAKE_LIMIT = BENCH_CONFIG.takeLimit;
const BATCH_SIZE = BENCH_CONFIG.batchSize;

const SELECT_ALL_SQL = 'SELECT * FROM order_events ORDER BY id ASC';
const SELECT_LIGHT_SQL =
  'SELECT id, country_code, status, total_cents, risk_score FROM order_events WHERE is_archived = 0 AND status = ? AND total_cents > ? AND risk_score < ? ORDER BY id ASC';

function roundRisk(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function summarizeDtos(dtos: readonly OrderEventDto[]): AggregateSummary {
  let count = 0;
  let totalCents = 0;
  let riskSum = 0;
  for (let i = 0; i < dtos.length; i++) {
    const d = dtos[i]!;
    count++;
    totalCents += d.netCents;
    riskSum += d.risk;
  }
  return { count, totalCents, riskSumRounded: roundRisk(riskSum) };
}

function summarizeRows(rows: readonly (RawSqliteOrderEventRow | OrderEventLightRow)[]): AggregateSummary {
  let count = 0;
  let totalCents = 0;
  let riskSum = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    count++;
    totalCents += r.total_cents;
    riskSum += r.risk_score;
  }
  return { count, totalCents, riskSumRounded: roundRisk(riskSum) };
}

/** Parse `--scale=s|m|l` from argv. */
export function parseScaleArg(argv: readonly string[]): ScaleName {
  const flag = argv.find((a) => a.startsWith('--scale='));
  const val = flag?.split('=')[1];
  if (val === 's' || val === 'm' || val === 'l') {
    return val;
  }
  return BENCH_CONFIG.defaultScale;
}

/** Parse `--profile=standard|toast` from argv. */
export function parseProfileArg(argv: readonly string[]): DatasetProfile {
  const flag = argv.find((a) => a.startsWith('--profile='));
  return flag?.split('=')[1] === 'toast' ? 'toast' : BENCH_CONFIG.defaultProfile;
}

/** Build all SQLite & in-memory workloads against an already-seeded DatabaseSync. */
export function createSqliteWorkloads(db: DatabaseSync): {
  readonly allRows: readonly RawSqliteOrderEventRow[];
  readonly entries: readonly WorkloadEntry[];
} {
  const selectAllStmt = db.prepare(SELECT_ALL_SQL);
  const selectLightStmt = db.prepare(SELECT_LIGHT_SQL);
  const allRows = selectAllStmt.all() as unknown as RawSqliteOrderEventRow[];

  const kysely = createKyselySqlite(db);
  const drizzle = createDrizzleSqlite(db);

  const entries: WorkloadEntry[] = [
    // =========================================================================
    // W1: In-memory 4-stage pipeline (filter -> map -> filter -> map -> aggregate)
    // =========================================================================
    {
      name: 'W1 / for-loop baseline',
      workload: 'W1',
      run(): AggregateSummary {
        let count = 0;
        let totalCents = 0;
        let riskSum = 0;
        for (let i = 0; i < allRows.length; i++) {
          const r = allRows[i]!;
          if (r.is_archived !== 0 || r.status !== 'paid') {
            continue;
          }
          const net = r.total_cents - r.discount_cents;
          if (net <= MIN_TOTAL || r.risk_score >= MAX_RISK) {
            continue;
          }
          count++;
          totalCents += net;
          riskSum += r.risk_score;
        }
        return { count, totalCents, riskSumRounded: roundRisk(riskSum) };
      },
    },
    {
      name: 'W1 / Array.prototype chain',
      workload: 'W1',
      run(): AggregateSummary {
        const dtos = allRows
          .filter((r) => r.is_archived === 0 && r.status === 'paid')
          .map((r) => ({ id: r.id, code: r.order_code, country: r.country_code, netCents: r.total_cents - r.discount_cents, risk: r.risk_score }))
          .filter((d) => d.netCents > MIN_TOTAL && d.risk < MAX_RISK);
        return summarizeDtos(dtos);
      },
    },
    {
      name: 'W1 / ES2025 Iterator Helpers',
      workload: 'W1',
      run(): AggregateSummary {
        let count = 0;
        let totalCents = 0;
        let riskSum = 0;
        const iter = allRows
          .values()
          .filter((r) => r.is_archived === 0 && r.status === 'paid')
          .map((r) => ({ id: r.id, code: r.order_code, country: r.country_code, netCents: r.total_cents - r.discount_cents, risk: r.risk_score }))
          .filter((d) => d.netCents > MIN_TOTAL && d.risk < MAX_RISK);
        for (const d of iter) {
          count++;
          totalCents += d.netCents;
          riskSum += d.risk;
        }
        return { count, totalCents, riskSumRounded: roundRisk(riskSum) };
      },
    },
    {
      name: 'W1 / @nodelinq/core Tier 1',
      workload: 'W1',
      run(): AggregateSummary {
        let count = 0;
        let totalCents = 0;
        let riskSum = 0;
        $(allRows)
          .where((r) => r.is_archived === 0 && r.status === 'paid')
          .select((r) => ({ id: r.id, code: r.order_code, country: r.country_code, netCents: r.total_cents - r.discount_cents, risk: r.risk_score }))
          .where((d) => d.netCents > MIN_TOTAL && d.risk < MAX_RISK)
          .forEachWhile((d) => {
            count++;
            totalCents += d.netCents;
            riskSum += d.risk;
            return true;
          });
        return { count, totalCents, riskSumRounded: roundRisk(riskSum) };
      },
    },

    // =========================================================================
    // W2: Short-circuit take(50) without SQL LIMIT (lazy advantage)
    // =========================================================================
    {
      name: 'W2 / raw all() + Array.filter().slice(50)',
      workload: 'W2',
      run(): readonly OrderEventDto[] {
        const rows = selectAllStmt.all() as unknown as RawSqliteOrderEventRow[];
        return rows
          .filter((r) => r.is_priority === 1 && r.total_cents > MIN_TOTAL)
          .slice(0, TAKE_LIMIT)
          .map((r) => ({ id: r.id, code: r.order_code, country: r.country_code, netCents: r.total_cents, risk: r.risk_score }));
      },
    },
    {
      name: 'W2 / raw iterate() + @nodelinq/core take(50)',
      workload: 'W2',
      run(): readonly OrderEventDto[] {
        return $(selectAllStmt.iterate() as Iterable<RawSqliteOrderEventRow>)
          .where((r) => r.is_priority === 1 && r.total_cents > MIN_TOTAL)
          .select((r) => ({ id: r.id, code: r.order_code, country: r.country_code, netCents: r.total_cents, risk: r.risk_score }))
          .take(TAKE_LIMIT)
          .toArray();
      },
    },
    {
      name: 'W2 / raw iterate() + ES2025 Iterator.take(50)',
      workload: 'W2',
      run(): readonly OrderEventDto[] {
        const it = selectAllStmt.iterate() as unknown as IteratorObject<RawSqliteOrderEventRow, undefined, unknown>;
        return it
          .filter((r) => r.is_priority === 1 && r.total_cents > MIN_TOTAL)
          .map((r) => ({ id: r.id, code: r.order_code, country: r.country_code, netCents: r.total_cents, risk: r.risk_score }))
          .take(TAKE_LIMIT)
          .toArray();
      },
    },
    {
      name: 'W2 / Kysely stream() + @nodelinq/async take(50)',
      workload: 'W2',
      async run(): Promise<readonly OrderEventDto[]> {
        const stream = kysely.selectFrom('order_events').selectAll().orderBy('id', 'asc').stream(BATCH_SIZE);
        return await async$(stream)
          .where((r) => r.is_priority === 1 && r.total_cents > MIN_TOTAL)
          .select((r) => ({ id: r.id, code: r.order_code, country: r.country_code, netCents: r.total_cents, risk: r.risk_score }))
          .take(TAKE_LIMIT)
          .toArray();
      },
    },
    {
      name: 'W2 / Drizzle .toSQL() + @nodelinq/core take(50)',
      workload: 'W2',
      run(): readonly OrderEventDto[] {
        const q = drizzle.select().from(orderEventsSqlite).orderBy(orderEventsSqlite.id);
        return $(drizzleToSqliteIterate(db, q))
          .where((r) => r.is_priority === 1 && r.total_cents > MIN_TOTAL)
          .select((r) => ({ id: r.id, code: r.order_code, country: r.country_code, netCents: r.total_cents, risk: r.risk_score }))
          .take(TAKE_LIMIT)
          .toArray();
      },
    },

    // =========================================================================
    // W3: Full-table scan & streaming aggregation
    // =========================================================================
    {
      name: 'W3 / Kysely execute() + Array.filter()',
      workload: 'W3',
      async run(): Promise<AggregateSummary> {
        const rows = await kysely.selectFrom('order_events').selectAll().orderBy('id', 'asc').execute();
        return summarizeRows(rows.filter((r) => r.is_archived === 0 && r.status === 'paid' && r.total_cents > MIN_TOTAL && r.risk_score < MAX_RISK));
      },
    },
    {
      name: 'W3 / Kysely stream() + @nodelinq/async reduce()',
      workload: 'W3',
      async run(): Promise<AggregateSummary> {
        const stream = kysely.selectFrom('order_events').selectAll().orderBy('id', 'asc').stream(BATCH_SIZE);
        const acc = await async$(stream)
          .where((r) => r.is_archived === 0 && r.status === 'paid' && r.total_cents > MIN_TOTAL && r.risk_score < MAX_RISK)
          .reduce({ count: 0, totalCents: 0, riskSum: 0 }, (a, r) => {
            a.count++;
            a.totalCents += r.total_cents;
            a.riskSum += r.risk_score;
            return a;
          });
        return { count: acc.count, totalCents: acc.totalCents, riskSumRounded: roundRisk(acc.riskSum) };
      },
    },
    {
      name: 'W3 / Drizzle all() + Array.filter()',
      workload: 'W3',
      async run(): Promise<AggregateSummary> {
        const rows = await drizzle.select().from(orderEventsSqlite).orderBy(orderEventsSqlite.id).all();
        return summarizeRows(rows.filter((r) => r.is_archived === 0 && r.status === 'paid' && r.total_cents > MIN_TOTAL && r.risk_score < MAX_RISK));
      },
    },
    {
      name: 'W3 / Drizzle .toSQL() + @nodelinq/core reduce()',
      workload: 'W3',
      run(): AggregateSummary {
        const q = drizzle.select().from(orderEventsSqlite).orderBy(orderEventsSqlite.id);
        const acc = $(drizzleToSqliteIterate(db, q))
          .where((r) => r.is_archived === 0 && r.status === 'paid' && r.total_cents > MIN_TOTAL && r.risk_score < MAX_RISK)
          .reduce({ count: 0, totalCents: 0, riskSum: 0 }, (a, r) => {
            a.count++;
            a.totalCents += r.total_cents;
            a.riskSum += r.risk_score;
            return a;
          });
        return { count: acc.count, totalCents: acc.totalCents, riskSumRounded: roundRisk(acc.riskSum) };
      },
    },

    // =========================================================================
    // W4: Pushdown projection & filter (5 light columns, skips notes + metadata)
    // =========================================================================
    {
      name: 'W4 / raw SQL pushdown (5 cols)',
      workload: 'W4',
      run(): AggregateSummary {
        const rows = selectLightStmt.all('paid', MIN_TOTAL, MAX_RISK) as unknown as OrderEventLightRow[];
        return summarizeRows(rows);
      },
    },
    {
      name: 'W4 / Kysely pushdown (5 cols)',
      workload: 'W4',
      async run(): Promise<AggregateSummary> {
        const rows = await kysely
          .selectFrom('order_events')
          .select(['id', 'country_code', 'status', 'total_cents', 'risk_score'])
          .where('is_archived', '=', 0)
          .where('status', '=', 'paid')
          .where('total_cents', '>', MIN_TOTAL)
          .where('risk_score', '<', MAX_RISK)
          .orderBy('id', 'asc')
          .execute();
        return summarizeRows(rows);
      },
    },
    {
      name: 'W4 / Drizzle pushdown (5 cols, single and())',
      workload: 'W4',
      async run(): Promise<AggregateSummary> {
        const rows = await drizzle
          .select({
            id: orderEventsSqlite.id,
            country_code: orderEventsSqlite.country_code,
            status: orderEventsSqlite.status,
            total_cents: orderEventsSqlite.total_cents,
            risk_score: orderEventsSqlite.risk_score,
          })
          .from(orderEventsSqlite)
          .where(
            and(
              eq(orderEventsSqlite.is_archived, 0),
              eq(orderEventsSqlite.status, 'paid'),
              gt(orderEventsSqlite.total_cents, MIN_TOTAL),
              lt(orderEventsSqlite.risk_score, MAX_RISK),
            ),
          )
          .orderBy(orderEventsSqlite.id)
          .all();
        return summarizeRows(rows);
      },
    },
    {
      name: 'W4 / @nodelinq/queryable raw SQLite (5 cols)',
      workload: 'W4',
      run(): AggregateSummary {
        const plan = queryable<RawSqliteOrderEventRow>('order_events')
          .where((e) =>
            e.is_archived.eq(0)
              .and(e.status.eq('paid'))
              .and(e.total_cents.gt(MIN_TOTAL))
              .and(e.risk_score.lt(MAX_RISK)),
          )
          .orderBy((e) => e.id)
          .select((e) => ({
            id: e.id,
            country_code: e.country_code,
            status: e.status,
            total_cents: e.total_cents,
            risk_score: e.risk_score,
          }));
        const { sql, params } = plan.toSql('sqlite');
        const rows = db.prepare(sql).all(...(params as (string | number | null)[])) as unknown as OrderEventLightRow[];
        return summarizeRows(rows);
      },
    },
    {
      name: 'W4 / @nodelinq/queryable Kysely adapter (5 cols)',
      workload: 'W4',
      async run(): Promise<AggregateSummary> {
        const plan = queryable<RawSqliteOrderEventRow>('order_events')
          .where((e) =>
            e.is_archived.eq(0)
              .and(e.status.eq('paid'))
              .and(e.total_cents.gt(MIN_TOTAL))
              .and(e.risk_score.lt(MAX_RISK)),
          )
          .orderBy((e) => e.id)
          .select((e) => ({
            id: e.id,
            country_code: e.country_code,
            status: e.status,
            total_cents: e.total_cents,
            risk_score: e.risk_score,
          }));
        const rows = (await toKyselyQuery(kysely as unknown as KyselyDatabaseLike, plan).execute()) as OrderEventLightRow[];
        return summarizeRows(rows);
      },
    },
    {
      name: 'W4 / @nodelinq/queryable Drizzle adapter (5 cols)',
      workload: 'W4',
      async run(): Promise<AggregateSummary> {
        const dOps: DrizzleOperators = { and, or, not, eq, ne, gt, gte, lt, lte, inArray, notInArray, isNull, isNotNull, like, between, asc, desc, sql: dsql };
        const plan = queryable<RawSqliteOrderEventRow>('order_events')
          .where((e) =>
            e.is_archived.eq(0)
              .and(e.status.eq('paid'))
              .and(e.total_cents.gt(MIN_TOTAL))
              .and(e.risk_score.lt(MAX_RISK)),
          )
          .orderBy((e) => e.id)
          .select((e) => ({
            id: e.id,
            country_code: e.country_code,
            status: e.status,
            total_cents: e.total_cents,
            risk_score: e.risk_score,
          }));
        const qb = toDrizzleQuery(drizzle as unknown as DrizzleDatabaseLike, orderEventsSqlite as unknown as Record<string, unknown>, plan, dOps);
        const rows = (await (qb as unknown as { all(): Promise<OrderEventLightRow[]> }).all());
        return summarizeRows(rows);
      },
    },

    // =========================================================================
    // W6: Falsification workload (blocking orderBy + groupBy: memory vs SQL pushdown)
    // =========================================================================
    {
      name: 'W6 / @nodelinq/core in-memory orderBy+groupBy',
      workload: 'W6',
      run(): readonly GroupedCountrySummary[] {
        const grouped = $(allRows)
          .where((r) => r.is_archived === 0 && r.status === 'paid')
          .orderByDescending((r) => r.total_cents)
          .groupBy((r) => r.country_code).$;
        const out: GroupedCountrySummary[] = [];
        for (const [country, rows] of grouped.entries()) {
          out.push({ country, count: rows.length, topTotalCents: rows[0]!.total_cents });
        }
        return out.sort((a, b) => a.country.localeCompare(b.country));
      },
    },
    {
      name: 'W6 / Drizzle SQL GROUP BY + MAX',
      workload: 'W6',
      async run(): Promise<readonly GroupedCountrySummary[]> {
        const rows = await drizzle
          .select({
            country: orderEventsSqlite.country_code,
            count: dsql<number>`COUNT(*)`,
            topTotalCents: dsql<number>`MAX(${orderEventsSqlite.total_cents})`,
          })
          .from(orderEventsSqlite)
          .where(and(eq(orderEventsSqlite.is_archived, 0), eq(orderEventsSqlite.status, 'paid')))
          .groupBy(orderEventsSqlite.country_code)
          .orderBy(orderEventsSqlite.country_code)
          .all();
        return rows.map((r) => ({ country: r.country, count: Number(r.count), topTotalCents: Number(r.topTotalCents) }));
      },
    },
    {
      name: 'W6 / Kysely SQL GROUP BY + MAX',
      workload: 'W6',
      async run(): Promise<readonly GroupedCountrySummary[]> {
        const rows = await kysely
          .selectFrom('order_events')
          .select((eb) => [
            'country_code as country',
            eb.fn.count<number>('id').as('count'),
            eb.fn.max<number>('total_cents').as('topTotalCents'),
          ])
          .where('is_archived', '=', 0)
          .where('status', '=', 'paid')
          .groupBy('country_code')
          .orderBy('country_code', 'asc')
          .execute();
        return rows
          .map((r) => ({ country: r.country, count: Number(r.count), topTotalCents: Number(r.topTotalCents) }));
      },
    },
    {
      name: 'W6 / @nodelinq/queryable raw SQLite GROUP BY + MAX',
      workload: 'W6',
      run(): readonly GroupedCountrySummary[] {
        const plan = queryable<RawSqliteOrderEventRow>('order_events')
          .where((e) => e.is_archived.eq(0).and(e.status.eq('paid')))
          .groupBy((e) => [e.country_code])
          .aggregate((e, agg) => ({
            country: e.country_code,
            count: agg.count(),
            topTotalCents: agg.max(e.total_cents),
          }))
          .orderBy((r) => r.country);
        const { sql, params } = plan.toSql('sqlite');
        const rows = db.prepare(sql).all(...(params as (string | number | null)[])) as unknown as {
          country: string;
          count: number;
          topTotalCents: number;
        }[];
        return rows.map((r) => ({ country: r.country, count: Number(r.count), topTotalCents: Number(r.topTotalCents) }));
      },
    },
  ];

  return { allRows, entries };
}
