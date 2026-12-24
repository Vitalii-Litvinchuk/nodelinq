# Специфікація `samples/studio/src/db/sqlite-wasm.ts`

- **Role**: `Adapter`

## Символи
### `SqlExecutionResult`
Результат виконання запиту: колонки, рядки, `EXPLAIN QUERY PLAN`, `durationMs`.
### `getSqlRuntime`
Ледачо ініціалізує singleton runtime `sql.js`.
### `createOrdersSqliteDb`
Створює in-memory SQLite БД, наповнену поточними замовленнями з `fakeapi.dev` (з індексом `idx_oe_status`).
### `runSqliteWithPlan`
Виконує параметризований SQL і повертає план виконання SQLite.
