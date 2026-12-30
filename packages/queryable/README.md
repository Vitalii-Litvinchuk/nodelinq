# @nodelinq/queryable

[![npm version](https://img.shields.io/npm/v/@nodelinq/queryable?style=flat-square)](https://www.npmjs.com/package/@nodelinq/queryable)
[![npm downloads](https://img.shields.io/npm/dm/@nodelinq/queryable?style=flat-square)](https://www.npmjs.com/package/@nodelinq/queryable)
[![install size](https://packagephobia.com/badge?p=@nodelinq/queryable)](https://packagephobia.com/result?p=@nodelinq/queryable)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](https://github.com/Vitalii-Litvinchuk/nodelinq/blob/main/LICENSE)

Type-safe Column Proxy **SQL Pushdown IR** for Node.js 24+ with zero native dependencies and structural adapters for **Kysely** and **Drizzle ORM**.

## Usage

```ts
import { queryable } from '@nodelinq/queryable';
import { toKyselyQuery } from '@nodelinq/queryable/kysely';
import { toDrizzleQuery } from '@nodelinq/queryable/drizzle';

const minTotal = 25_000;
const maxRisk = 0.85;

const plan = queryable<OrderEventRow>('order_events')
  .where((e) =>
    e.is_archived.eq(false)
      .and(e.status.eq('paid'))
      .and(e.total_cents.gt(minTotal))
      .and(e.risk_score.lt(maxRisk)),
  )
  .orderBy((e) => e.id)
  .take(50)
  .select((e) => ({ id: e.id, country: e.country_code, totalCents: e.total_cents }));

const { sql, params } = plan.toSql('postgres');
// or 'sqlite' (auto-binds booleans as 0/1 and emits LIMIT -1 OFFSET ? when needed)
```

## Safety Guarantees

- Zero `Function.prototype.toString()` parsing and zero native binaries; lexical JS variables work directly as bound parameters (`$1`, `?`).
- Strict identifier allowlist (`/^[A-Za-z_][A-Za-z0-9_]*$/`) on table names, column names, and aliases (`assertSafeIdentifier`).
- `col.eq(null)` / `col.neq(null)` compile to `IS NULL` / `IS NOT NULL`; empty `in([])` / `notIn([])` compile to `1 = 0` / `1 = 1`.
- Supports `groupBy` + `aggregate` (`count`, `sum`, `min`, `max`, `avg`), `orderBy` / `thenBy`, `skip` / `take`, and standalone `compileQueryPlan()`.
- Drizzle adapter combines all filters into a single `.where(and(...))` call so `.$dynamic()` never silently overwrites predicates.

## Benchmarks

- End-to-end SQL pushdown latency, throughput, and V8 `HeapProfiler` allocation comparisons against raw drivers, Kysely, and Drizzle ORM across `node:sqlite` and PostgreSQL 17 are documented in [`samples/orms/RESULTS.md`](https://github.com/Vitalii-Litvinchuk/nodelinq/blob/main/samples/orms/RESULTS.md).
