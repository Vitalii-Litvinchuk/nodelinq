# Специфікація `packages/queryable/src/kysely-adapter.ts`

- **Role**: `Adapter`

## Символи
### `KyselyBinaryOp`
Закритий юніон підтримуваних бінарних та null-перевірочних SQL-операторів для Kysely (`=`, `!=`, `>`, `>=`, `<`, `<=`, `in`, `not in`, `like`, `ilike`, `is`, `is not`).
### `KyselyExpressionBuilderLike`
Типізований структурний інтерфейс виразобудівника Kysely `<TExpr = unknown>` (без обов’язкової runtime-залежності на `kysely`).
### `KyselySelectBuilderLike`
Структурний інтерфейс `SelectQueryBuilder<TResult = unknown>` у Kysely зі збереженням типу рядків результату в `execute()`.
### `KyselyDatabaseLike`
Структурний інтерфейс `Kysely<DB>`.
### `toKyselyQuery`
Транслює `QueryPlanIR` із `Queryable<T, TResult>` у Kysely `SelectQueryBuilder<TResult>` (проєкція, `WHERE`, `DISTINCT`, `GROUP BY`, `ORDER BY`, `LIMIT`, `OFFSET`).
### `buildKyselyPredicate`
Рекурсивно перетворює `PredicateExpr` у вираз Kysely через `ExpressionBuilder`.
### `buildKyselyAggregate`
Перетворює `ProjectionSpec` агрегату в `eb.fn.<op>(col).as(alias)`.
