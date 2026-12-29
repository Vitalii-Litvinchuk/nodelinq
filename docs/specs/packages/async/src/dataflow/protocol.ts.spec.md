# Специфікація `packages/async/src/dataflow/protocol.ts`

- **Role**: `Adapter`

## Символи
### `SourceHub`
Спільний диспетчер вихідної черги, лінків з фільтрами, `maxMessages` та 2PC-резервування.
### `nextMessageToken`
Монотонний генератор `DataflowMessageHeader`.
### `createCompletionPair`
Створює `Promise` завершення блоку з одноразовим `resolve`/`reject`.
### `createSourceHub`
Створює `SourceHub<TOut>` поверх `RingBuffer`.
### `sendAsync`
Асинхронно відправляє повідомлення у `ITargetBlock` із повагою до `boundedCapacity` і `AbortSignal`.
### `receiveAsync`
Асинхронно отримує наступне повідомлення з `ISourceBlock` із повагою до `AbortSignal`.
