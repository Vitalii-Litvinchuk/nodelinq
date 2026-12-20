# Специфікація `samples/orms/src/orm-drizzle.ts`

- **Role**: `CompositionRoot`

## Символи
### `orderEventsSqlite`
Схема Drizzle ORM (`sqlite-core`) для 20-колонкової таблиці `order_events`.
### `orderEventsPg`
Схема Drizzle ORM (`pg-core`) для 20-колонкової таблиці `order_events`.
### `createDrizzleSqlite`
Створює клієнт Drizzle ORM поверх вбудованого `node:sqlite` (`DatabaseSync`) через `drizzle-orm/sqlite-proxy` (без нативної залежності `better-sqlite3`).
### `createDrizzlePg`
Створює клієнт Drizzle ORM поверх `pg.Pool`.
### `drizzleToSqliteIterate`
Tier 2 міст: `.toSQL()` → `db.prepare(sql).iterate(...params)` (нуль Promise на рядок).
### `drizzleToPgCursor`
Tier 2 міст: `.toSQL()` → `pg-cursor` стрім із керованим `batchSize`.
