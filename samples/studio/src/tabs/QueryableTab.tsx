import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import type { Database } from 'sql.js';
import { queryable } from '@nodelinq/queryable';
import { toDrizzleQuery, type DrizzleDatabaseLike, type DrizzleOperators } from '@nodelinq/queryable/drizzle';
import { toKyselyQuery, type KyselyDatabaseLike, type KyselyExpressionBuilderLike, type KyselySelectBuilderLike } from '@nodelinq/queryable/kysely';
import { formatUsd, type DataOrigin, type OrderRecord } from '../data/fakeapi.ts';
import { createOrdersSqliteDb, runSqliteWithPlan, type SqlExecutionResult } from '../db/sqlite-wasm.ts';
import { CodePlayground } from '../lib/CodePlayground.tsx';

export interface QueryableTabProps {
  readonly orders: readonly OrderRecord[];
  readonly origin: DataOrigin;
}

export type QueryMode = 'filter' | 'group';

export function QueryableTab(props: QueryableTabProps) {
  const [mode, setMode] = createSignal<QueryMode>('filter');
  const [status, setStatus] = createSignal('');
  const [country, setCountry] = createSignal('');
  const [minTotalDollars, setMinTotalDollars] = createSignal(0);
  const [limit, setLimit] = createSignal(15);

  const [db, setDb] = createSignal<Database | null>(null);
  const [dbError, setDbError] = createSignal<string | null>(null);
  const [sqlResult, setSqlResult] = createSignal<SqlExecutionResult | null>(null);

  const availableStatuses = createMemo(() =>
    Array.from(new Set(props.orders.map((o) => o.status))).sort(),
  );
  const availableCountries = createMemo(() =>
    Array.from(new Set(props.orders.map((o) => o.country_code))).sort(),
  );

  createEffect(
    () => props.orders,
    (orders) => {
      let cancelled = false;
      setDbError(null);
      createOrdersSqliteDb(orders)
        .then((instance) => {
          if (cancelled) {
            instance.close();
            return;
          }
          setDb(instance);
        })
        .catch((err) => {
          if (!cancelled) setDbError(err instanceof Error ? err.message : String(err));
        });
      return () => {
        cancelled = true;
      };
    },
  );

  const compiled = createMemo(() => {
    const minCents = minTotalDollars() * 100;
    const chosenStatus = status();
    const chosenCountry = country();
    const rowLimit = limit();

    if (mode() === 'group') {
      let plan = queryable<OrderRecord>('order_events');
      if (chosenStatus !== '') plan = plan.where((e) => e.status.eq(chosenStatus));
      if (chosenCountry !== '') plan = plan.where((e) => e.country_code.eq(chosenCountry));
      const grouped = plan
        .groupBy((e) => [e.country_code])
        .aggregate((e, agg) => ({
          country_code: e.country_code,
          order_count: agg.count(),
          top_total_cents: agg.max(e.total_cents),
        }))
        .orderByDescending((r) => r.order_count);

      return {
        plan: grouped,
        sqlite: grouped.toSql('sqlite'),
        postgres: grouped.toSql('postgres'),
      };
    }

    let plan = queryable<OrderRecord>('order_events').where((e) => e.total_cents.gte(minCents));
    if (chosenStatus !== '') plan = plan.where((e) => e.status.eq(chosenStatus));
    if (chosenCountry !== '') plan = plan.where((e) => e.country_code.eq(chosenCountry));
    const finalPlan = plan
      .orderByDescending((e) => e.total_cents)
      .take(rowLimit)
      .select((e) => ({
        code: e.code,
        customer_name: e.customer_name,
        country_code: e.country_code,
        status: e.status,
        total_cents: e.total_cents,
      }));

    return {
      plan: finalPlan,
      sqlite: finalPlan.toSql('sqlite'),
      postgres: finalPlan.toSql('postgres'),
    };
  });

  createEffect(
    () => ({ db: db(), sql: compiled().sqlite.sql, params: compiled().sqlite.params }),
    (state) => {
      if (state.db === null) return;
      setSqlResult(runSqliteWithPlan(state.db, state.sql, state.params));
    },
  );

  const adapterPreview = createMemo(() => {
    const anyPlan = compiled().plan as unknown as Parameters<typeof toKyselyQuery<OrderRecord, Record<string, unknown>>>[1];
    const eb = Object.assign(
      (col: unknown, op: string, val: unknown) => `${String(col)} ${op} ${JSON.stringify(val)}`,
      {
        and: (xs: readonly string[]) => `(${xs.join(' AND ')})`,
        or: (xs: readonly string[]) => `(${xs.join(' OR ')})`,
        not: (x: string) => `NOT(${x})`,
        lit: (v: unknown) => String(v),
        fn: {
          count: (col: string) => ({ as: (a: string) => `COUNT(${col}) AS ${a}` }),
          max: (col: string) => ({ as: (a: string) => `MAX(${col}) AS ${a}` }),
        },
      },
    ) as KyselyExpressionBuilderLike<string>;

    const kTrace: string[] = [];
    const kBuilder: KyselySelectBuilderLike = {
      selectAll() { kTrace.push('selectAll()'); return kBuilder; },
      select(sel) {
        const out = typeof sel === 'function' ? sel(eb) : sel;
        kTrace.push(`select(${JSON.stringify(out)})`);
        return kBuilder;
      },
      distinct() { kTrace.push('distinct()'); return kBuilder; },
      where(expr) {
        const out = typeof expr === 'function' ? expr(eb) : expr;
        kTrace.push(`where(${String(out)})`);
        return kBuilder;
      },
      groupBy(cols) { kTrace.push(`groupBy(${cols.join(', ')})`); return kBuilder; },
      orderBy(col, dir) { kTrace.push(`orderBy(${col}, '${dir}')`); return kBuilder; },
      limit(n) { kTrace.push(`limit(${String(n)})`); return kBuilder; },
      offset(n) { kTrace.push(`offset(${String(n)})`); return kBuilder; },
      async execute() { return []; },
    };
    const kDb: KyselyDatabaseLike = { selectFrom: (t) => { kTrace.push(`selectFrom('${t}')`); return kBuilder; } };
    toKyselyQuery(kDb, anyPlan);

    const dOps: DrizzleOperators<string, string> = {
      and: (...xs) => `and(${xs.join(', ')})`,
      or: (...xs) => `or(${xs.join(', ')})`,
      not: (x) => `not(${x})`,
      eq: (c, v) => `eq(${c}, ${JSON.stringify(v)})`,
      ne: (c, v) => `ne(${c}, ${JSON.stringify(v)})`,
      gt: (c, v) => `gt(${c}, ${JSON.stringify(v)})`,
      gte: (c, v) => `gte(${c}, ${JSON.stringify(v)})`,
      lt: (c, v) => `lt(${c}, ${JSON.stringify(v)})`,
      lte: (c, v) => `lte(${c}, ${JSON.stringify(v)})`,
      inArray: (c, vs) => `inArray(${c}, ${JSON.stringify(vs)})`,
      notInArray: (c, vs) => `notInArray(${c}, ${JSON.stringify(vs)})`,
      isNull: (c) => `isNull(${c})`,
      isNotNull: (c) => `isNotNull(${c})`,
      like: (c, p) => `like(${c}, ${JSON.stringify(p)})`,
      between: (c, l, h) => `between(${c}, ${JSON.stringify(l)}, ${JSON.stringify(h)})`,
      asc: (c) => `asc(${c})`,
      desc: (c) => `desc(${c})`,
      sql: (strs, ...vals) => strs.reduce((acc, s, i) => acc + s + (i < vals.length ? String(vals[i]) : ''), ''),
    };
    const dTrace: string[] = [];
    const dBuilder = {
      from() { dTrace.push('from(order_events)'); return dBuilder; },
      where(cond: unknown) { dTrace.push(`where(${String(cond)})`); return dBuilder; },
      groupBy(...cols: unknown[]) { dTrace.push(`groupBy(${cols.map(String).join(', ')})`); return dBuilder; },
      orderBy(...cols: unknown[]) { dTrace.push(`orderBy(${cols.map(String).join(', ')})`); return dBuilder; },
      limit(n: number) { dTrace.push(`limit(${String(n)})`); return dBuilder; },
      offset(n: number) { dTrace.push(`offset(${String(n)})`); return dBuilder; },
    };
    const dDb: DrizzleDatabaseLike = {
      select: (fields) => {
        dTrace.push(`select(${fields ? Object.keys(fields).join(', ') : '*'})`);
        return dBuilder;
      },
    };
    toDrizzleQuery(
      dDb,
      {
        id: 't.id',
        code: 't.code',
        user_id: 't.user_id',
        customer_name: 't.customer_name',
        country_code: 't.country_code',
        category: 't.category',
        product_title: 't.product_title',
        status: 't.status',
        payment_method: 't.payment_method',
        total_cents: 't.total_cents',
        created_at: 't.created_at',
      },
      anyPlan,
      dOps,
    );

    return {
      kysely: kTrace.join('\n  .'),
      drizzle: dTrace.join('\n  .'),
    };
  });

  return (
    <section id="panel-sql" role="tabpanel" aria-labelledby="tab-sql" class="tab-panel">
      <div class="tab-intro">
        <div>
          <h2>SQL Explorer</h2>
          <p>Run typed pushdown queries against the loaded {props.origin === 'fallback' ? 'fallback' : 'fakeapi.dev'} orders in SQLite WASM.</p>
        </div>
        <span class="pkg-name">@nodelinq/queryable</span>
      </div>

      <div class="split-grid">
        <div class="surface-panel">
          <div class="controls-row" style={{ 'justify-content': 'space-between' }}>
            <p class="panel-label">Filters</p>
            <div class="seg-group">
              <button type="button" class="seg-btn" aria-pressed={mode() === 'filter' ? 'true' : 'false'} onClick={() => setMode('filter')}>
                Filter
              </button>
              <button type="button" class="seg-btn" aria-pressed={mode() === 'group' ? 'true' : 'false'} onClick={() => setMode('group')}>
                GROUP BY
              </button>
            </div>
          </div>

          <div class="controls-row">
            <label class="field">
              <span>Status</span>
              <select value={status()} onChange={(e) => setStatus(e.currentTarget.value)}>
                <option value="">All</option>
                <For each={availableStatuses()} keyed={(s) => s}>{(s) => <option value={s()}>{s()}</option>}</For>
              </select>
            </label>
            <label class="field">
              <span>Country</span>
              <select value={country()} onChange={(e) => setCountry(e.currentTarget.value)}>
                <option value="">All</option>
                <For each={availableCountries()} keyed={(c) => c}>{(c) => <option value={c()}>{c()}</option>}</For>
              </select>
            </label>
            <Show when={mode() === 'filter'}>
              <label class="field">
                <span>Min total ($)</span>
                <input
                  type="number"
                  min="0"
                  max="5000"
                  step="50"
                  value={minTotalDollars()}
                  onInput={(e) => setMinTotalDollars(Number(e.currentTarget.value) || 0)}
                />
              </label>
              <label class="field">
                <span>Limit</span>
                <input
                  type="number"
                  min="1"
                  max="50"
                  value={limit()}
                  onInput={(e) => setLimit(Math.max(1, Math.min(50, Number(e.currentTarget.value) || 15)))}
                />
              </label>
            </Show>
          </div>

          <Show when={dbError()}>
            <div class="callout callout-danger">{dbError()}</div>
          </Show>

          <Show when={sqlResult()} fallback={<div class="callout">Initializing SQLite…</div>}>
            {(res) => (
              <>
                <div class="metrics-strip">
                  <div class="metric">
                    <span class="metric-label">SQLite Time</span>
                    <span class="metric-value metric-accent">{res().durationMs.toFixed(2)} ms</span>
                  </div>
                  <div class="metric">
                    <span class="metric-label">Rows</span>
                    <span class="metric-value">{res().rows.length}</span>
                  </div>
                </div>
                <div class="callout">
                  <strong>Plan:</strong> <code class="code-inline">{res().explain.join(' → ')}</code>
                </div>
                <div class="table-wrap">
                  <table class="data-table">
                    <thead>
                      <tr>
                        <For each={res().columns} keyed={(col) => col}>{(col) => <th>{col()}</th>}</For>
                      </tr>
                    </thead>
                    <tbody>
                      <For each={res().rows} keyed={(row) => String(row.code ?? row.country_code ?? JSON.stringify(row))}>
                        {(row) => (
                          <tr>
                            <For each={res().columns} keyed={(col) => col}>
                              {(col) => {
                                const val = () => row()[col()];
                                return (
                                  <td>
                                    {col().endsWith('_cents') && typeof val() === 'number'
                                      ? formatUsd(val() as number)
                                      : String(val() ?? 'NULL')}
                                  </td>
                                );
                              }}
                            </For>
                          </tr>
                        )}
                      </For>
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Show>
        </div>

        <div class="surface-panel">
          <p class="panel-label">SQLite SQL</p>
          <pre class="code-block">{`${compiled().sqlite.sql}\n-- params: ${JSON.stringify(compiled().sqlite.params)}`}</pre>
          <p class="panel-label">PostgreSQL SQL</p>
          <pre class="code-block">{`${compiled().postgres.sql}\n-- params: ${JSON.stringify(compiled().postgres.params)}`}</pre>
          <p class="panel-label">Kysely &amp; Drizzle Adapters</p>
          <pre class="code-block">{`// Kysely\n${adapterPreview().kysely}\n\n// Drizzle\n${adapterPreview().drizzle}`}</pre>
          <CodePlayground
            label="Try @nodelinq/queryable live (Ctrl+Enter)"
            initialCode={`// Available: queryable, runSql (executes in SQLite WASM)
const plan = queryable('order_events')
  .where((e) => e.total_cents.gte(10000))
  .groupBy((e) => [e.status])
  .aggregate((e, agg) => ({
    status: e.status,
    orders: agg.count(),
    max_cents: agg.max(e.total_cents),
  }))
  .orderByDescending((r) => r.orders);

const compiled = plan.toSql('sqlite');
return {
  sqlite: compiled,
  postgres: plan.toSql('postgres'),
  rows: runSql(compiled.sql, compiled.params),
};`}
            scope={{
              queryable,
              runSql: (sql: string, params: readonly unknown[]) => {
                const instance = db();
                if (instance === null) throw new Error('SQLite is still initializing.');
                return runSqliteWithPlan(instance, sql, params).rows;
              },
            }}
          />
        </div>
      </div>
    </section>
  );
}
