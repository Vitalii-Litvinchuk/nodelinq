# Специфікація `packages/queryable/src/expr-proxy.ts`

- **Role**: `CompositionRoot`

## Символи
### `createColumnProxy`
Створює `Proxy`-мапу колонок для безпечної побудови `PredicateExpr` та вибору імен колонок без `Function.prototype.toString()`.
### `unwrapBoolExpr`
Витягує сирий `PredicateExpr` AST із публічного `BoolExpr`.
### `unwrapColumnName`
Витягує перевірене ім’я колонки з `ColumnExpr`.
### `unwrapAggregateSpec`
Витягує дескриптор агрегату або колонки для `aggregate()`.
### `createBoolExpr`
Створює імутабельний `BoolExpr` (`.and()`, `.or()`, `.not()`) навколо `PredicateExpr`.
### `createColumnExpr`
Створює `ColumnExpr` для конкретної колонки з валідованим ім’ям.
### `createAggregateBuilder`
Створює `AggregateBuilder` (`count`, `sum`, `min`, `max`, `avg`).
### `assertSafeIdentifier`
Валідує таблицю, колонку або аліас за `IDENTIFIER_REGEX`.
### `assertFiniteParam`
Відхиляє `NaN`, `Infinity`, `-Infinity` у числових SQL-параметрах.
### `assertSafeNonNegativeInt`
Валідує параметри `skip` (`OFFSET`) та `take` (`LIMIT`) як невід’ємні safe integer.
### `TaggedBoolExpr`
Внутрішній інтерфейс `BoolExpr` із символом `BOOL_EXPR_NODE`.
### `TaggedColumnExpr`
Внутрішній інтерфейс `ColumnExpr` із символом `COLUMN_EXPR_NAME`.
### `AggregateDescriptor`
Внутрішній дескриптор агрегату (`kind`, `column`).
