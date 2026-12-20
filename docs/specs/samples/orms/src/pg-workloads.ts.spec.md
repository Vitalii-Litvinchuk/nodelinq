# Специфікація `samples/orms/src/pg-workloads.ts`

- **Role**: `CompositionRoot`

## Символи
### `KyselyPgDatabase`
Схема Kysely для PostgreSQL із нативними `boolean` та `jsonb` (`OrderEventRow`).
### `createPgWorkloads`
Формує сценарії W2, W3, W4 і W6 для PostgreSQL (`pg`, `pg-cursor`, `postgres.js`, **Kysely**, **Drizzle ORM**, `@nodelinq/async`, `@nodelinq/core`) та повертає `EXPLAIN (ANALYZE, BUFFERS)` для W4.
### `roundRisk`
Округлює суму ризиків для точного порівняння чисел з рухомою комою.
### `summarizeRows`
Зводить відфільтровані рядки у `AggregateSummary`.
