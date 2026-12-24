/**
 * Canonical PostgreSQL workloads (W2, W3, W4, W6) comparing:
 *   - Raw `pg` pool (`query()` and `pg-cursor` streaming)
 *   - `postgres.js` (`sql.unsafe()` and `.cursor(batchSize)`)
 *   - Kysely over `pg` (`.execute()`, `.stream(batchSize)` + `@nodelinq/async`, SQL pushdown)
 *   - Drizzle ORM over `node-postgres` (`select()`, `.toSQL()` + `pg-cursor` + `@nodelinq/async`, SQL pushdown)
 *   - W6 falsification: `@nodelinq/core` in-memory `orderBy+groupBy` vs SQL `GROUP BY + MAX`
 */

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
  ilike,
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
import { Kysely, PostgresDialect } from 'kysely';
import type pg from 'pg';
import Cursor from 'pg-cursor';
import postgres from 'postgres';
import { BENCH_CONFIG } from './config.ts';
import type {
  AggregateSummary,
  GroupedCountrySummary,
  OrderEventDto,
  OrderEventLightRow,
  OrderEventRow,
} from './contracts.ts';
import { createDrizzlePg, drizzleToPgCursor, orderEventsPg } from './orm-drizzle.ts';
import { streamPostgresWithCursor } from './pg-db.ts';
import type { WorkloadEntry } from './workloads.ts';

/** Kysely PostgreSQL table schema matching native PG booleans and JSONB. */
export interface KyselyPgDatabase {
  order_events: OrderEventRow;
}

const MIN_TOTAL = BENCH_CONFIG.minTotalCentsFilter;
const MAX_RISK = BENCH_CONFIG.maxRiskFilter;
const TAKE_LIMIT = BENCH_CONFIG.takeLimit;
const PG_CURSOR_BATCH = BENCH_CONFIG.pgCursorBatchSize;

const SELECT_ALL_SQL = 'SELECT * FROM order_events ORDER BY id ASC';
const SELECT_LIGHT_SQL =
  'SELECT id, country_code, status, total_cents, risk_score FROM order_events WHERE is_archived = false AND status = $1 AND total_cents > $2 AND risk_score < $3 ORDER BY id ASC';

function roundRisk(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function summarizeRows(rows: readonly (OrderEventRow | OrderEventLightRow)[]): AggregateSummary {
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

/** Build all PostgreSQL workloads against an already-seeded pool and `postgres.js` client. */
export async function createPgWorkloads(
  pool: pg.Pool,
  pgJs: postgres.Sql,
): Promise<{ readonly entries: readonly WorkloadEntry[]; readonly explainW4: readonly string[] }> {
  const kysely = new Kysely<KyselyPgDatabase>({
    dialect: new PostgresDialect({ pool, cursor: Cursor }),
  });
  const drizzle = createDrizzlePg(pool);
  const preloadedRes = await pool.query<OrderEventRow>(SELECT_ALL_SQL);
  const allRows = preloadedRes.rows;

  const explainRes = await pool.query<{ 'QUERY PLAN': string }>(
    `EXPLAIN (ANALYZE, BUFFERS) ${SELECT_LIGHT_SQL}`,
    ['paid', MIN_TOTAL, MAX_RISK],
  );
  const explainW4 = explainRes.rows.map((r) => r['QUERY PLAN']);

  const entries: WorkloadEntry[] = [
    // =========================================================================
    // W2: Short-circuit take(50) without SQL LIMIT (cursor / streaming advantage)
    // =========================================================================
    {
      name: 'PG W2 / raw pg query() + Array.filter().slice(50)',
      workload: 'W2',
      async run(): Promise<readonly OrderEventDto[]> {
        const res = await pool.query<OrderEventRow>(SELECT_ALL_SQL);
        return res.rows
          .filter((r) => r.is_priority && r.total_cents > MIN_TOTAL)
          .slice(0, TAKE_LIMIT)
          .map((r) => ({ id: r.id, code: r.order_code, country: r.country_code, netCents: r.total_cents, risk: r.risk_score }));
      },
    },
    {
      name: 'PG W2 / pg-cursor(1000) + @nodelinq/async take(50)',
      workload: 'W2',
      async run(): Promise<readonly OrderEventDto[]> {
        const stream = streamPostgresWithCursor(pool, SELECT_ALL_SQL, [], PG_CURSOR_BATCH);
        return await async$(stream)
          .where((r) => r.is_priority && r.total_cents > MIN_TOTAL)
          .select((r) => ({ id: r.id, code: r.order_code, country: r.country_code, netCents: r.total_cents, risk: r.risk_score }))
          .take(TAKE_LIMIT)
          .toArray();
      },
    },
    {
      name: 'PG W2 / postgres.js cursor(1000) + @nodelinq/async take(50)',
      workload: 'W2',
      async run(): Promise<readonly OrderEventDto[]> {
        async function* yieldRows(): AsyncGenerator<OrderEventRow> {
          const cursor = pgJs<OrderEventRow[]>`SELECT * FROM order_events ORDER BY id ASC`.cursor(PG_CURSOR_BATCH);
          for await (const batch of cursor) {
            for (let i = 0; i < batch.length; i++) {
              yield batch[i]!;
            }
          }
        }
        return await async$(yieldRows())
          .where((r) => r.is_priority && r.total_cents > MIN_TOTAL)
          .select((r) => ({ id: r.id, code: r.order_code, country: r.country_code, netCents: r.total_cents, risk: r.risk_score }))
          .take(TAKE_LIMIT)
          .toArray();
      },
    },
    {
      name: 'PG W2 / Kysely stream(1000) + @nodelinq/async take(50)',
      workload: 'W2',
      async run(): Promise<readonly OrderEventDto[]> {
        const stream = kysely.selectFrom('order_events').selectAll().orderBy('id', 'asc').stream(PG_CURSOR_BATCH);
        return await async$(stream)
          .where((r) => r.is_priority && r.total_cents > MIN_TOTAL)
          .select((r) => ({ id: r.id, code: r.order_code, country: r.country_code, netCents: r.total_cents, risk: r.risk_score }))
          .take(TAKE_LIMIT)
          .toArray();
      },
    },
    {
      name: 'PG W2 / Drizzle .toSQL() + pg-cursor + @nodelinq/async take(50)',
      workload: 'W2',
      async run(): Promise<readonly OrderEventDto[]> {
        const q = drizzle.select().from(orderEventsPg).orderBy(orderEventsPg.id);
        return await async$(drizzleToPgCursor(pool, q, PG_CURSOR_BATCH))
          .where((r) => r.is_priority && r.total_cents > MIN_TOTAL)
          .select((r) => ({ id: r.id, code: r.order_code, country: r.country_code, netCents: r.total_cents, risk: r.risk_score }))
          .take(TAKE_LIMIT)
          .toArray();
      },
    },

    // =========================================================================
    // W3: Full-table scan & streaming aggregation (20 cols incl. JSONB metadata)
    // =========================================================================
    {
      name: 'PG W3 / Kysely execute() + Array.filter()',
      workload: 'W3',
      async run(): Promise<AggregateSummary> {
        const rows = await kysely.selectFrom('order_events').selectAll().orderBy('id', 'asc').execute();
        return summarizeRows(rows.filter((r) => !r.is_archived && r.status === 'paid' && r.total_cents > MIN_TOTAL && r.risk_score < MAX_RISK));
      },
    },
    {
      name: 'PG W3 / Kysely stream(1000) + @nodelinq/async reduce()',
      workload: 'W3',
      async run(): Promise<AggregateSummary> {
        const stream = kysely.selectFrom('order_events').selectAll().orderBy('id', 'asc').stream(PG_CURSOR_BATCH);
        const acc = await async$(stream)
          .where((r) => !r.is_archived && r.status === 'paid' && r.total_cents > MIN_TOTAL && r.risk_score < MAX_RISK)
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
      name: 'PG W3 / Drizzle select() + Array.filter()',
      workload: 'W3',
      async run(): Promise<AggregateSummary> {
        const rows = await drizzle.select().from(orderEventsPg).orderBy(orderEventsPg.id);
        return summarizeRows(rows.filter((r) => !r.is_archived && r.status === 'paid' && r.total_cents > MIN_TOTAL && r.risk_score < MAX_RISK));
      },
    },
    {
      name: 'PG W3 / Drizzle .toSQL() + pg-cursor + @nodelinq/async reduce()',
      workload: 'W3',
      async run(): Promise<AggregateSummary> {
        const q = drizzle.select().from(orderEventsPg).orderBy(orderEventsPg.id);
        const acc = await async$(drizzleToPgCursor(pool, q, PG_CURSOR_BATCH))
          .where((r) => !r.is_archived && r.status === 'paid' && r.total_cents > MIN_TOTAL && r.risk_score < MAX_RISK)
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
      name: 'PG W3 / postgres.js cursor(1000) row-by-row + @nodelinq/async reduce()',
      workload: 'W3',
      async run(): Promise<AggregateSummary> {
        async function* yieldRows(): AsyncGenerator<OrderEventRow> {
          const cursor = pgJs<OrderEventRow[]>`SELECT * FROM order_events ORDER BY id ASC`.cursor(PG_CURSOR_BATCH);
          for await (const batch of cursor) {
            for (let i = 0; i < batch.length; i++) {
              yield batch[i]!;
            }
          }
        }
        const acc = await async$(yieldRows())
          .where((r) => !r.is_archived && r.status === 'paid' && r.total_cents > MIN_TOTAL && r.risk_score < MAX_RISK)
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
      name: 'PG W3 / postgres.js cursor(1000) direct batch-reduce',
      workload: 'W3',
      async run(): Promise<AggregateSummary> {
        let count = 0;
        let totalCents = 0;
        let riskSum = 0;
        const cursor = pgJs<OrderEventRow[]>`SELECT * FROM order_events ORDER BY id ASC`.cursor(PG_CURSOR_BATCH);
        for await (const batch of cursor) {
          for (let i = 0; i < batch.length; i++) {
            const r = batch[i]!;
            if (!r.is_archived && r.status === 'paid' && r.total_cents > MIN_TOTAL && r.risk_score < MAX_RISK) {
              count++;
              totalCents += r.total_cents;
              riskSum += r.risk_score;
            }
          }
        }
        return { count, totalCents, riskSumRounded: roundRisk(riskSum) };
      },
    },

    // =========================================================================
    // W4: SQL pushdown projection & filter (5 light columns, skips notes + JSONB)
    // =========================================================================
    {
      name: 'PG W4 / raw pg SQL pushdown (5 cols)',
      workload: 'W4',
      async run(): Promise<AggregateSummary> {
        const res = await pool.query<OrderEventLightRow>(SELECT_LIGHT_SQL, ['paid', MIN_TOTAL, MAX_RISK]);
        return summarizeRows(res.rows);
      },
    },
    {
      name: 'PG W4 / postgres.js SQL pushdown (5 cols)',
      workload: 'W4',
      async run(): Promise<AggregateSummary> {
        const rows = await pgJs<OrderEventLightRow[]>`
          SELECT id, country_code, status, total_cents, risk_score
          FROM order_events
          WHERE is_archived = false AND status = 'paid' AND total_cents > ${MIN_TOTAL} AND risk_score < ${MAX_RISK}
          ORDER BY id ASC
        `;
        return summarizeRows(rows);
      },
    },
    {
      name: 'PG W4 / Kysely pushdown (5 cols)',
      workload: 'W4',
      async run(): Promise<AggregateSummary> {
        const rows = await kysely
          .selectFrom('order_events')
          .select(['id', 'country_code', 'status', 'total_cents', 'risk_score'])
          .where('is_archived', '=', false)
          .where('status', '=', 'paid')
          .where('total_cents', '>', MIN_TOTAL)
          .where('risk_score', '<', MAX_RISK)
          .orderBy('id', 'asc')
          .execute();
        return summarizeRows(rows);
      },
    },
    {
      name: 'PG W4 / Drizzle pushdown (5 cols, single and())',
      workload: 'W4',
      async run(): Promise<AggregateSummary> {
        const rows = await drizzle
          .select({
            id: orderEventsPg.id,
            country_code: orderEventsPg.country_code,
            status: orderEventsPg.status,
            total_cents: orderEventsPg.total_cents,
            risk_score: orderEventsPg.risk_score,
          })
          .from(orderEventsPg)
          .where(
            and(
              eq(orderEventsPg.is_archived, false),
              eq(orderEventsPg.status, 'paid'),
              gt(orderEventsPg.total_cents, MIN_TOTAL),
              lt(orderEventsPg.risk_score, MAX_RISK),
            ),
          )
          .orderBy(orderEventsPg.id);
        return summarizeRows(rows);
      },
    },
    {
      name: 'PG W4 / @nodelinq/queryable raw pg (5 cols)',
      workload: 'W4',
      async run(): Promise<AggregateSummary> {
        const plan = queryable<OrderEventRow>('order_events')
          .where((e) =>
            e.is_archived.eq(false)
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
        const { sql, params } = plan.toSql('postgres');
        const res = await pool.query<OrderEventLightRow>(sql, params as unknown[]);
        return summarizeRows(res.rows);
      },
    },
    {
      name: 'PG W4 / @nodelinq/queryable Kysely adapter (5 cols)',
      workload: 'W4',
      async run(): Promise<AggregateSummary> {
        const plan = queryable<OrderEventRow>('order_events')
          .where((e) =>
            e.is_archived.eq(false)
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
      name: 'PG W4 / @nodelinq/queryable Drizzle adapter (5 cols)',
      workload: 'W4',
      async run(): Promise<AggregateSummary> {
        const dOps: DrizzleOperators = { and, or, not, eq, ne, gt, gte, lt, lte, inArray, notInArray, isNull, isNotNull, like, ilike, between, asc, desc, sql: dsql };
        const plan = queryable<OrderEventRow>('order_events')
          .where((e) =>
            e.is_archived.eq(false)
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
        const qb = toDrizzleQuery(drizzle as unknown as DrizzleDatabaseLike, orderEventsPg as unknown as Record<string, unknown>, plan, dOps);
        const rows = (await (qb as unknown as PromiseLike<OrderEventLightRow[]>));
        return summarizeRows(rows);
      },
    },

    // =========================================================================
    // W6: Falsification (blocking orderBy + groupBy: memory vs SQL GROUP BY)
    // =========================================================================
    {
      name: 'PG W6 / @nodelinq/core in-memory orderBy+groupBy',
      workload: 'W6',
      run(): readonly GroupedCountrySummary[] {
        const grouped = $(allRows)
          .where((r) => !r.is_archived && r.status === 'paid')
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
      name: 'PG W6 / Drizzle SQL GROUP BY + MAX',
      workload: 'W6',
      async run(): Promise<readonly GroupedCountrySummary[]> {
        const rows = await drizzle
          .select({
            country: orderEventsPg.country_code,
            count: dsql<number>`COUNT(*)::int`,
            topTotalCents: dsql<number>`MAX(${orderEventsPg.total_cents})::bigint`,
          })
          .from(orderEventsPg)
          .where(and(eq(orderEventsPg.is_archived, false), eq(orderEventsPg.status, 'paid')))
          .groupBy(orderEventsPg.country_code)
          .orderBy(orderEventsPg.country_code);
        return rows.map((r) => ({ country: r.country, count: Number(r.count), topTotalCents: Number(r.topTotalCents) }));
      },
    },
    {
      name: 'PG W6 / Kysely SQL GROUP BY + MAX',
      workload: 'W6',
      async run(): Promise<readonly GroupedCountrySummary[]> {
        const rows = await kysely
          .selectFrom('order_events')
          .select((eb) => [
            'country_code as country',
            eb.fn.count<number>('id').as('count'),
            eb.fn.max<number>('total_cents').as('topTotalCents'),
          ])
          .where('is_archived', '=', false)
          .where('status', '=', 'paid')
          .groupBy('country_code')
          .orderBy('country_code', 'asc')
          .execute();
        return rows.map((r) => ({ country: r.country, count: Number(r.count), topTotalCents: Number(r.topTotalCents) }));
      },
    },
    {
      name: 'PG W6 / @nodelinq/queryable raw pg GROUP BY + MAX',
      workload: 'W6',
      async run(): Promise<readonly GroupedCountrySummary[]> {
        const plan = queryable<OrderEventRow>('order_events')
          .where((e) => e.is_archived.eq(false).and(e.status.eq('paid')))
          .groupBy((e) => [e.country_code])
          .aggregate((e, agg) => ({
            country: e.country_code,
            count: agg.count(),
            topTotalCents: agg.max(e.total_cents),
          }))
          .orderBy((r) => r.country);
        const { sql, params } = plan.toSql('postgres');
        const res = await pool.query<{ country: string; count: string | number; topTotalCents: string | number }>(sql, params as unknown[]);
        return res.rows.map((r) => ({ country: r.country, count: Number(r.count), topTotalCents: Number(r.topTotalCents) }));
      },
    },
  ];

  return { entries, explainW4 };
}
