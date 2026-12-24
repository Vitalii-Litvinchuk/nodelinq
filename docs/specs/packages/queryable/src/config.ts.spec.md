# Специфікація `packages/queryable/src/config.ts`

- **Role**: `Config`

## Символи
### `SqlDialect`
Константний об’єкт діалектів SQL (`Sqlite`, `Postgres`).
### `BooleanMode`
Константний об’єкт режимів кодування `boolean` (`Integer`, `Native`).
### `ExprOp`
Константний об’єкт операторів порівняння AST.
### `AggregateOp`
Константний об’єкт SQL-агрегатів (`Count`, `Sum`, `Min`, `Max`, `Avg`).
### `OrderDir`
Константний об’єкт напрямків сортування (`Asc`, `Desc`).
### `IDENTIFIER_REGEX`
Регулярний вираз білого списку SQL-ідентифікаторів (`/^[A-Za-z_][A-Za-z0-9_]*$/`).
### `QUERYABLE_MESSAGES`
Каталог англомовних повідомлень про помилки валідації IR та компіляції SQL.
