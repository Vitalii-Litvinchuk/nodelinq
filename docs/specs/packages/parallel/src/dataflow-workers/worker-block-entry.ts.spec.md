# Специфікація `packages/parallel/src/dataflow-workers/worker-block-entry.ts`

- **Role**: `Adapter`

## Символи
### `WorkerTaskRequest`
Контракт повідомлення до ESM-воркера (`id`, `moduleUrl`, `exportName`, `payload`).
### `WorkerTaskResponse`
Контракт відповіді ESM-воркера (`id`, `ok`, `result`, `error`).
