# Специфікація `apps/clearflow/server/adapters/scoring-worker.ts`

- **Role**: `Adapter`

### `ParallelScoringSummary`
Підсумок пакетного CPU-скорингу з `SharedArrayBuffer` і статичними ESM-стадіями.

### `scoreAmountsParallel`
Запускає `.asParallel()` / `parallel$` із `whereModule`, `selectModule`, `aggregateModule` без `eval`.

### `createClearingWorkerBlocks`
Створює `createWorkerTransformBlock` і `createWorkerActionBlock` для інтеграції в `@nodelinq/async/dataflow`.
