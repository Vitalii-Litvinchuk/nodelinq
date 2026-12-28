# Специфікація `packages/parallel/src/worker-entry.ts`

- **Role**: `Adapter`

## Символи
### `INTEGER_LIMITS`
Таблиця меж цілочисельних `TypedArray` для застосування `NumericPolicy` у worker-потоці.
### `WorkerStagePayload`
Контракт стадії воркера (`fnSource` або `moduleUrl` + `exportName` для CSP-безпечного імпорту).
### `WorkerMessage`
Контракт вхідних повідомлень `sab-count`, `sab-write`, `chunk`, `aggregate`.
### `compileFn`
Компілює рядок функції в ізольованій області видимості (лише за наявності динамічної кодогенерації).
### `resolveStageFn`
Завантажує функцію стадії з ESM-модуля (`import()`) або компілює `fnSource`.
### `buildKernel`
Формує масив виконуваних стадій конвеєра всередині воркера.
### `checkCancel`
Перевіряє атомарний прапор скасування `AbortSignal` у `SharedArrayBuffer`.
### `applyTypedNumericPolicy`
Застосовує `NumericPolicy` (`truncate`, `round`, `floor`, `ceil`, `clamp`, `throw`) перед записом у цілочисельний `SharedArrayBuffer`.
### `runPipeline`
Проганяє один елемент крізь збудований конвеєр стадій воркера.
### `handleMessage`
Асинхронний обробник повідомлень `parentPort` без `{ eval: true }`.
