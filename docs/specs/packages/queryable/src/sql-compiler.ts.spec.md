# Специфікація `packages/queryable/src/sql-compiler.ts`

- **Role**: `Atom`

## Символи
### `compileQueryPlan`
Компілює `QueryPlanIR` у параметризований `{ sql, params, dialect }` для `sqlite` (`?`, `LIMIT -1 OFFSET ?`, `0`/`1`) або `postgres` (`$1..$N`, native `boolean`, `ILIKE`).
### `quoteIdent`
Валідує й екранує SQL-ідентифікатор подвійними лапками (`"name"`).
### `compilePredicate`
Рекурсивно компілює `PredicateExpr` із коректними дужками, `IS NULL`/`IS NOT NULL`, `IN ()` → `1 = 0`, `NOT IN ()` → `1 = 1` і параметризацією.
### `compileComparison`
Компілює один листовий предикат порівняння.
### `compileProjection`
Компілює один елемент списку `SELECT` (колонка або агрегат з аліасом).
### `normalizeParam`
Перетворює `boolean` відповідно до `booleanMode` та перевіряє скінченність чисел.
