# Специфікація `apps/clearflow/server/adapters/storage-repo.ts`

- **Role**: `Adapter`

### `StorageRepo`
Репозиторій збереження, курсорної гідрації (`asyncFromBatches`), аналітики (`@nodelinq/queryable` `./kysely` + `./drizzle`) та оптимістичних оновлень (HTTP `207`).

### `openStorageRepo`
Ініціалізує SQLite (`node:sqlite`, за замовчуванням у пам'яті або на диску) із DDL та Kysely/Drizzle адаптерами.

### `mapDbRowToRecord`
Конвертує плоский `DbOrderRow` у `ClearedOrderRecord`.

### `createNodeSqliteDialect`
Мінімальний діалект Kysely поверх вбудованого `node:sqlite` `DatabaseSync`.
