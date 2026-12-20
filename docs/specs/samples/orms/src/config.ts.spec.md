# Специфікація `samples/orms/src/config.ts`

- **Role**: `Config`

## Символи
### `BENCH_CONFIG`
Константи сідування, опорної дати, масштабів `2k`/`20k`/`100k`, порогів фільтрації, шляхів до БД та параметрів `HeapProfiler`.
### `DOMAIN_VALUES`
Закриті словники `statuses`, `channels`, `currencies`, `countries`.
### `SQLITE_DDL`
DDL-схема та індекси для SQLite (`order_events`, 20 колонок).
### `PG_DDL`
DDL-схема та індекси для PostgreSQL (`order_events`, 20 колонок).
### `SQLITE_PRAGMAS`
Канонічні `PRAGMA` для стабільного та швидкого SQLite-бенчмарку.
### `LIGHT_COLUMNS`
Список 5 легких колонок для W4 pushdown.
### `ALL_COLUMNS`
Список усіх 20 колонок таблиці `order_events`.
