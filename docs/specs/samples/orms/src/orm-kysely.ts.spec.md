# Специфікація `samples/orms/src/orm-kysely.ts`

- **Role**: `CompositionRoot`

## Символи
### `KyselyDatabase`
Інтерфейс схеми Kysely для таблиці `order_events`.
### `createKyselySqlite`
Створює `Kysely<KyselyDatabase>` поверх вбудованого `node:sqlite` (`DatabaseSync`) із підтримкою `.execute()` та `.stream()`.
### `createKyselyPg`
Створює `Kysely<KyselyDatabase>` поверх `pg.Pool` для PostgreSQL-треку.
### `kyselyNodeSqliteDialect`
Мінімальний Kysely-діалект для синхронного `node:sqlite` без зовнішніх залежностей.
### `NodeSqliteConnection`
Внутрішня реалізація `DatabaseConnection` для `node:sqlite` (`executeQuery` та `streamQuery` через `stmt.iterate()`).
### `NodeSqliteDriver`
Внутрішній read-only `Driver`, що повертає єдине `NodeSqliteConnection`.
### `DatabaseConnection`
Імпортований контракт типу з `kysely`, який реалізує `NodeSqliteConnection`.
### `Dialect`
Імпортований контракт типу з `kysely`, який повертає `kyselyNodeSqliteDialect`.
### `Driver`
Імпортований контракт типу з `kysely`, який реалізує `NodeSqliteDriver`.
### `QueryResult`
Імпортований контракт типу з `kysely` для результатів `executeQuery` та `streamQuery`.
### `TransactionSettings`
Імпортований контракт типу з `kysely` у сигнатурі `beginTransaction`.
