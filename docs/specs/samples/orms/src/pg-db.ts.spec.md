# Специфікація `samples/orms/src/pg-db.ts`

- **Role**: `CompositionRoot`

## Символи
### `createPgPool`
Створює пул `pg.Pool` із узгодженими парсерами `BIGINT` → `number`.
### `seedPostgresDb`
Створює схему, заливає батчами через `UNNEST` (в обхід ліміту 65 535 параметрів), будує індекси, виконує `VACUUM (FREEZE, ANALYZE)` та `pg_prewarm`.
### `streamPostgresWithCursor`
Асинхронний генератор поверх `pg-cursor` із керованим `batchSize` і гарантованим закриттям курсора в `finally`.
### `getPostgresControlTotals`
Повертає `count` та `sum(total_cents)` для звірки з SQLite.
