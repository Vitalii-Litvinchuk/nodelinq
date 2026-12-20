# Специфікація `packages/async/src/contracts.ts`

- **Role**: `Contract`

## Символи
### `AsyncIteratorShape`
Тег форми лінивого асинхронного ітератора.
### `ReadableShape`
Тег форми Node.js `Readable`.
### `AsyncOptions`
Опції конкурентності, батчу, порядку та `AbortSignal`.
### `AsyncLower`
Типове відображення `.$`: `AsyncIterator` → лінивий ітератор, `Readable` → новий `Readable`, інші форми → `Promise<Lower<S, T>>`.
### `AsyncSeq`
Повний інтерфейс асинхронної типозберігаючої послідовності.
### `AsyncBridgeReport`
Звіт інсталяції async-моста.
### `NumericPolicyValue`
Об'єднання допустимих політик `NumericPolicy`.
