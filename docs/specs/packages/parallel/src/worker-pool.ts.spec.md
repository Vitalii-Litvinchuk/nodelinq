# Специфікація `packages/parallel/src/worker-pool.ts`

- **Role**: `Adapter`

## Символи
### `executeParallelTasks`
Виконує масив задач у ледачому пулі `worker_threads`.
### `disposeWorkerPool`
Примусово завершує всі воркери пулу.
### `canGenerateCode`
Одноразова перевірка доступності `new Function`.
### `validateSerializableFn`
Pre-flight перевірка функції на `[native code]` або bound.
### `compileFn`
Компіляція функції всередині воркера.
### `buildKernel`
Збірка злитого ланцюга стадій всередині воркера.
### `checkCancel`
Перевірка атомарного прапора скасування у `SharedArrayBuffer`.
### `scheduleIdleCleanup`
Відкладене завершення простоюючих воркерів (`idleTimer.unref()`).
