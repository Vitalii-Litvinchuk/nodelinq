# Специфікація `packages/queryable/src/drizzle-adapter.ts`

- **Role**: `Adapter`

## Символи
### `DrizzleOperators`
Структурний контракт операторів Drizzle `<TExpr = unknown, TCol = unknown>` (`and`, `or`, `not`, `eq`, `ne`, `gt`, `gte`, `lt`, `lte`, `inArray`, `notInArray`, `isNull`, `isNotNull`, `like`, `ilike`, `between`, `asc`, `desc`, `sql`).
### `DrizzleQueryBuilderLike`
Структурний інтерфейс `db.select(fields).from(table)` `<TResult = unknown>` у Drizzle ORM (опційний `execute?(): Promise<TResult[]>`).
### `DrizzleDatabaseLike`
Структурний інтерфейс екземпляра Drizzle ORM.
### `toDrizzleQuery`
Транслює `QueryPlanIR` із `Queryable<T, TResult>` у запит Drizzle ORM `<TResult>` із прив’язкою ключів `table` до `keyof T & string` та **єдиним** викликом `.where(and(...))` (захист від тихого перезапису фільтрів у `.$dynamic()`).
### `buildDrizzlePredicate`
Рекурсивно перетворює `PredicateExpr` у Drizzle-вираз.
### `buildDrizzleSelectShape`
Формує об’єкт проєкції `select({ alias: table[col] })` або агрегатів для Drizzle.
### `mapOperator`
Відображає листовий `PredicateExpr` у відповідний оператор `DrizzleOperators`.
