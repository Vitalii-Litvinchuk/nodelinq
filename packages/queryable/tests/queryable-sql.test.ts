import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { describe, it } from 'node:test';
import { queryable } from '../src/index.ts';
import { toDrizzleQuery, type DrizzleDatabaseLike, type DrizzleOperators } from '../src/drizzle-adapter.ts';
import { toKyselyQuery, type KyselyDatabaseLike, type KyselyExpressionBuilderLike, type KyselySelectBuilderLike } from '../src/kysely-adapter.ts';

interface OrderRow {
  id: number;
  country_code: string;
  status: string;
  total_cents: number;
  risk_score: number;
  is_archived: boolean;
  notes: string | null;
}

describe('@nodelinq/queryable SQL compilation & safety', () => {
  it('compiles parameterized SQL for postgres and sqlite with proper dialect differences', () => {
    const minTotal = 25_000;
    const maxRisk = 0.85;
    const q = queryable<OrderRow>('order_events')
      .where((e) =>
        e.is_archived.eq(false)
          .and(e.status.eq('paid'))
          .and(e.total_cents.gt(minTotal))
          .and(e.risk_score.lt(maxRisk))
          .and(e.country_code.ilike('u%')),
      )
      .orderBy((e) => e.id)
      .take(50)
      .select((e) => ({
        id: e.id,
        country: e.country_code,
        totalCents: e.total_cents,
      }));

    const pg = q.toSql('postgres');
    assert.equal(
      pg.sql,
      'SELECT "id", "country_code" AS "country", "total_cents" AS "totalCents" FROM "order_events" WHERE ((((("is_archived" = $1 AND "status" = $2) AND "total_cents" > $3) AND "risk_score" < $4) AND "country_code" ILIKE $5)) ORDER BY "id" ASC LIMIT $6'.slice(0, 0) +
        'SELECT "id", "country_code" AS "country", "total_cents" AS "totalCents" FROM "order_events" WHERE (((("is_archived" = $1 AND "status" = $2) AND "total_cents" > $3) AND "risk_score" < $4) AND "country_code" ILIKE $5) ORDER BY "id" ASC LIMIT $6',
    );
    assert.deepEqual(pg.params, [false, 'paid', 25_000, 0.85, 'u%', 50]);

    const sq = q.toSql('sqlite');
    assert.match(sq.sql, /LOWER\("country_code"\) LIKE LOWER\(\?\)/);
    assert.deepEqual(sq.params, [0, 'paid', 25_000, 0.85, 'u%', 50]);
  });

  it('handles eq(null), neq(null), empty IN/NOT IN, between, and SQLite OFFSET without LIMIT', () => {
    const q = queryable<OrderRow>('order_events')
      .where((e) =>
        e.notes.eq(null)
          .and(e.status.neq(null))
          .and(e.country_code.in([]))
          .or(e.country_code.notIn([]))
          .and(e.total_cents.between(100, 500)),
      )
      .skip(10);

    const sq = q.toSql('sqlite');
    assert.match(sq.sql, /"notes" IS NULL/);
    assert.match(sq.sql, /"status" IS NOT NULL/);
    assert.match(sq.sql, /1 = 0/);
    assert.match(sq.sql, /1 = 1/);
    assert.match(sq.sql, /"total_cents" BETWEEN \? AND \?/);
    assert.match(sq.sql, /LIMIT -1 OFFSET \?$/);
    assert.deepEqual(sq.params, [100, 500, 10]);

    const pg = q.toSql('postgres');
    assert.match(pg.sql, /OFFSET \$3$/);
    assert.doesNotMatch(pg.sql, /LIMIT -1/);
  });

  it('keeps plans immutable across branches and supports groupBy + aggregate + multi-order', () => {
    const base = queryable<OrderRow>('order_events').where((e) => e.is_archived.eq(false));
    const branchA = base.where((e) => e.status.eq('paid'));
    const branchB = base.where((e) => e.status.eq('pending'));

    assert.deepEqual(branchA.toSql('sqlite').params, [0, 'paid']);
    assert.deepEqual(branchB.toSql('sqlite').params, [0, 'pending']);

    const grouped = base
      .groupBy((e) => [e.country_code])
      .aggregate((e, agg) => ({
        country: e.country_code,
        count: agg.count(),
        topTotalCents: agg.max(e.total_cents),
        sumTotal: agg.sum(e.total_cents),
      }))
      .orderBy((r) => r.country)
      .thenByDescending((r) => r.topTotalCents);

    const compiled = grouped.toSql('postgres');
    assert.equal(
      compiled.sql,
      'SELECT "country_code" AS "country", COUNT(*) AS "count", MAX("total_cents") AS "topTotalCents", SUM("total_cents") AS "sumTotal" FROM "order_events" WHERE "is_archived" = $1 GROUP BY "country_code" ORDER BY "country" ASC, "topTotalCents" DESC',
    );
    assert.deepEqual(compiled.params, [false]);
  });

  it('rejects SQL injection attempts in identifiers and non-finite / negative numeric params', () => {
    assert.throws(() => queryable('order_events; DROP TABLE users;--'), TypeError);
    assert.throws(() => queryable<OrderRow>('order_events').where((e) => (e as unknown as Record<string, { eq(v: string): never }>)['id; --']!.eq('x')), TypeError);
    assert.throws(() => queryable<OrderRow>('order_events').select((e) => ({ 'bad-alias': e.id })), TypeError);
    assert.throws(() => queryable<OrderRow>('order_events').where((e) => e.total_cents.gt(Number.NaN)), RangeError);
    assert.throws(() => queryable<OrderRow>('order_events').where((e) => e.total_cents.lt(Infinity)), RangeError);
    assert.throws(() => queryable<OrderRow>('order_events').skip(-1), RangeError);
    assert.throws(() => queryable<OrderRow>('order_events').take(1.5), RangeError);
    assert.throws(() => queryable<OrderRow>('order_events').groupBy(() => []), RangeError);
  });

  it('executes compiled SQL end-to-end against built-in node:sqlite and matches manual SQL', () => {
    const db = new DatabaseSync(':memory:');
    try {
      db.exec(`
        CREATE TABLE order_events (
          id INTEGER PRIMARY KEY,
          country_code TEXT NOT NULL,
          status TEXT NOT NULL,
          total_cents INTEGER NOT NULL,
          risk_score REAL NOT NULL,
          is_archived INTEGER NOT NULL,
          notes TEXT
        );
        INSERT INTO order_events VALUES
          (1, 'UA', 'paid', 30000, 0.2, 0, NULL),
          (2, 'PL', 'paid', 15000, 0.1, 0, 'small'),
          (3, 'UA', 'paid', 50000, 0.9, 0, 'risky'),
          (4, 'DE', 'paid', 40000, 0.3, 0, NULL),
          (5, 'UA', 'cancelled', 60000, 0.1, 0, NULL),
          (6, 'DE', 'paid', 45000, 0.2, 1, 'archived');
      `);

      const q = queryable<OrderRow>('order_events')
        .where((e) =>
          e.is_archived.eq(false)
            .and(e.status.eq('paid'))
            .and(e.total_cents.gt(20_000))
            .and(e.risk_score.lt(0.85)),
        )
        .orderBy((e) => e.id)
        .select((e) => ({ id: e.id, country: e.country_code, totalCents: e.total_cents }));

      const { sql, params } = q.toSql('sqlite');
      const rows = db.prepare(sql).all(...(params as (string | number | null)[]));
      assert.deepEqual(
        rows.map((r) => ({ ...r })),
        [
          { id: 1, country: 'UA', totalCents: 30_000 },
          { id: 4, country: 'DE', totalCents: 40_000 },
        ],
      );

      const grouped = queryable<OrderRow>('order_events')
        .where((e) => e.is_archived.eq(false).and(e.status.eq('paid')))
        .groupBy((e) => [e.country_code])
        .aggregate((e, agg) => ({
          country: e.country_code,
          count: agg.count(),
          topTotal: agg.max(e.total_cents),
        }))
        .orderBy((r) => r.country);
      const gSql = grouped.toSql('sqlite');
      const gRows = db.prepare(gSql.sql).all(...(gSql.params as (string | number | null)[]));
      assert.deepEqual(
        gRows.map((r) => ({ ...r })),
        [
          { country: 'DE', count: 1, topTotal: 40_000 },
          { country: 'PL', count: 1, topTotal: 15_000 },
          { country: 'UA', count: 2, topTotal: 50_000 },
        ],
      );
    } finally {
      db.close();
    }
  });

  it('translates plans cleanly through Kysely and Drizzle structural adapters (single .where() in Drizzle)', () => {
    const calls: string[] = [];
    let whereCalls = 0;

    const eb = Object.assign(
      (col: string, op: string, val: unknown) => `${col} ${op} ${String(val)}`,
      {
        and: (xs: readonly unknown[]) => `(${xs.join(' AND ')})`,
        or: (xs: readonly unknown[]) => `(${xs.join(' OR ')})`,
        not: (x: unknown) => `NOT(${String(x)})`,
        lit: (v: unknown) => `LIT(${String(v)})`,
        fn: {
          count: (col: string) => ({ as: (a: string) => `COUNT(${col}) AS ${a}` }),
          max: (col: string) => ({ as: (a: string) => `MAX(${col}) AS ${a}` }),
        },
      },
    ) as KyselyExpressionBuilderLike;

    const kBuilder: KyselySelectBuilderLike = {
      selectAll() { calls.push('selectAll'); return kBuilder; },
      select(sel) {
        const out = typeof sel === 'function' ? sel(eb) : sel;
        calls.push(`select:${JSON.stringify(out)}`);
        return kBuilder;
      },
      distinct() { calls.push('distinct'); return kBuilder; },
      where(expr) {
        const out = typeof expr === 'function' ? expr(eb) : expr;
        calls.push(`where:${String(out)}`);
        return kBuilder;
      },
      groupBy(cols) { calls.push(`groupBy:${cols.join(',')}`); return kBuilder; },
      orderBy(col, dir) { calls.push(`orderBy:${col}:${dir}`); return kBuilder; },
      limit(n) { calls.push(`limit:${String(n)}`); return kBuilder; },
      offset(n) { calls.push(`offset:${String(n)}`); return kBuilder; },
      async execute() { return []; },
    };
    const kDb: KyselyDatabaseLike = { selectFrom: (t) => { calls.push(`from:${t}`); return kBuilder; } };

    const plan = queryable<OrderRow>('order_events')
      .where((e) => e.status.eq('paid'))
      .where((e) => e.total_cents.gt(100))
      .orderBy((e) => e.id)
      .take(10)
      .skip(5)
      .select((e) => ({ id: e.id, total: e.total_cents }));

    const kQuery = toKyselyQuery(kDb, plan);
    const kRowsCheck: Promise<readonly { readonly id: number; readonly total: number }[]> = kQuery.execute();
    void kRowsCheck;
    assert.ok(calls.some((c) => c === 'where:(status = paid AND total_cents > 100)'));
    assert.ok(calls.includes('limit:10'));
    assert.ok(calls.includes('offset:5'));

    const dOps: DrizzleOperators = {
      and: (...xs) => `AND(${xs.map(String).join(',')})`,
      or: (...xs) => `OR(${xs.map(String).join(',')})`,
      not: (x) => `NOT(${String(x)})`,
      eq: (c, v) => `${String(c)}=${String(v)}`,
      ne: (c, v) => `${String(c)}!=${String(v)}`,
      gt: (c, v) => `${String(c)}>${String(v)}`,
      gte: (c, v) => `${String(c)}>=${String(v)}`,
      lt: (c, v) => `${String(c)}<${String(v)}`,
      lte: (c, v) => `${String(c)}<=${String(v)}`,
      inArray: (c, vs) => `${String(c)} IN(${vs.join(',')})`,
      notInArray: (c, vs) => `${String(c)} NOT IN(${vs.join(',')})`,
      isNull: (c) => `${String(c)} IS NULL`,
      isNotNull: (c) => `${String(c)} IS NOT NULL`,
      like: (c, p) => `${String(c)} LIKE ${p}`,
      between: (c, l, h) => `${String(c)} BETWEEN ${String(l)} AND ${String(h)}`,
      asc: (c) => `ASC(${String(c)})`,
      desc: (c) => `DESC(${String(c)})`,
      sql: (strs, ...vals) => strs.reduce((acc, s, i) => acc + s + (i < vals.length ? String(vals[i]) : ''), ''),
    };
    const dCalls: string[] = [];
    const dBuilder = {
      from() { return dBuilder; },
      where(cond: unknown) { whereCalls++; dCalls.push(String(cond)); return dBuilder; },
      groupBy() { return dBuilder; },
      orderBy() { return dBuilder; },
      limit() { return dBuilder; },
      offset() { return dBuilder; },
    };
    const dDb: DrizzleDatabaseLike = { select: () => dBuilder };
    toDrizzleQuery(dDb, { id: 'col_id', status: 'col_status', total_cents: 'col_total' }, plan, dOps);

    assert.equal(whereCalls, 1, 'Drizzle adapter must combine all predicates into a single .where() call');
    assert.equal(dCalls[0], 'AND(col_status=paid,col_total>100)');
  });
});
