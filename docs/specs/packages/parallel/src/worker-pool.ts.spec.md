# Специфікація `packages/parallel/src/worker-pool.ts`

- **Role**: `Adapter`

## Символи
### `resolveWorkerEntryUrl`
Повертає URL статичного ESM-файла воркера (`worker-entry.ts` у source-режимі або `worker-entry.js` у `dist/`) без `{ eval: true }`.
### `executeParallelTasks`
Виконує масив задач у ледачому пулі `worker_threads` поверх `worker-entry`.
### `disposeWorkerPool`
Примусово завершує всі воркери пулу.
### `canGenerateCode`
Одноразова перевірка доступності `new Function` у поточному процесі V8.
### `validateSerializableFn`
Pre-flight перевірка функції на `[native code]` або `bound `.
### `scheduleIdleCleanup`
Відкладене завершення простоюючих воркерів (`idleTimer.unref()`).
