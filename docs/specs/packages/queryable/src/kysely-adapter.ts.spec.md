# Специфікація `packages/queryable/src/kysely-adapter.ts`

- **Role**: `Adapter`

## Символи
### `KyselyExpressionBuilderLike`
Структурний інтерфейс виразобудівника Kysely (без обов’язкової runtime-залежності на `kysely`).
### `KyselySelectBuilderLike`
Структурний інтерфейс `SelectQueryBuilder` у Kysely.
### `KyselyDatabaseLike`
Структурний інтерфейс `Kysely<DB>`.
### `toKyselyQuery`
Транслює `QueryPlanIR` із `Queryable` у типобезпечний Kysely `SelectQueryBuilder` (проєкція, `WHERE`, `DISTINCT`, `GROUP BY`, `ORDER BY`, `LIMIT`, `OFFSET`).
### `buildKyselyPredicate`
Рекурсивно перетворює `PredicateExpr` у вираз Kysely через `ExpressionBuilder`.
### `buildKyselyAggregate`
Перетворює `ProjectionSpec` агрегату в `eb.fn.<op>(col).as(alias)`.
