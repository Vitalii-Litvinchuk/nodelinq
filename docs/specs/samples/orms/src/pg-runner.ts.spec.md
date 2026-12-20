# Специфікація `samples/orms/src/pg-runner.ts`

- **Role**: `CompositionRoot`

## Символи
### `main`
Запускає крос-БД перевірку паритету (PostgreSQL 17 проти SQLite), `EXPLAIN (ANALYZE, BUFFERS)`, Pass A (`tinybench`) або Pass B (`--alloc` із `--expose-gc`).
