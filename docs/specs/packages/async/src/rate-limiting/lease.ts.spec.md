# Специфікація `packages/async/src/rate-limiting/lease.ts`

- **Role**: `Adapter`

## Символи
### `noop`
Спільна порожня функція звільнення для статичних синглтонів лізів.
### `ACQUIRED_NOOP_LEASE`
Статичний ліз успіху без стану звільнення (`/* @__PURE__ */`).
### `REJECTED_LEASE`
Статичний ліз відмови (`/* @__PURE__ */`).
### `createRetryAfterLease`
Створює ліз відмови із `retryAfterMs`.
### `createCallbackLease`
Створює ідемпотентний ліз із колбеком звільнення (`dispose` + `DISPOSE_SYMBOL`).
### `QueuedAcquireRequest`
Внутрішній вузол очікування для черги лімітера.
### `WaitQueue`
Інтерфейс черги очікувачів із підтримкою FIFO/LIFO та очищення при `dispose()`.
### `createWaitQueue`
Двохрежимна черга очікувачів (`oldestFirst` на `RingBuffer` / `newestFirst` стек) із `AbortHub`.
