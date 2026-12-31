# Специфікація `apps/clearflow/server/main.ts`

- **Role**: `CompositionRoot`

### `main`
Точка входу ClearFlow сервера з graceful shutdown (`SIGINT`/`SIGTERM` -> `close()` + `disposeWorkerPool()`).
