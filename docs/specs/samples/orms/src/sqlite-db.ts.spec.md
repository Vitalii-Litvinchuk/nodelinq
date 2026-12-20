# Специфікація `samples/orms/src/sqlite-db.ts`

- **Role**: `CompositionRoot`

## Символи
### `openSqliteDb`
Відкриває `node:sqlite` `DatabaseSync` із вирівняними `PRAGMA`.
### `seedSqliteDb`
Створює схему, заливає `count` рядків у одній транзакції підготовленим виразом, будує індекси постфактум та виконує `ANALYZE; PRAGMA optimize;`.
### `decodeSqliteRow`
Перетворює сирий рядок SQLite у канонічний `OrderEventRow`.
### `getSqliteControlTotals`
Повертає `count` та `sum(total_cents)` для звірки з PostgreSQL.
