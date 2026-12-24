# Специфікація `samples/studio/src/tabs/QueryableTab.tsx`

- **Role**: `CompositionRoot`

## Символи
### `QueryableTabProps`
Вхідні властивості вкладки (`orders`).
### `QueryMode`
Режим SQL-запиту (`filter` | `group`).
### `QueryableTab`
Демонстрація `@nodelinq/queryable`: жива компіляція `sqlite`/`postgres`, адаптери Kysely/Drizzle і реальне виконання в `sql.js` (SQLite WASM) з `EXPLAIN QUERY PLAN`.
