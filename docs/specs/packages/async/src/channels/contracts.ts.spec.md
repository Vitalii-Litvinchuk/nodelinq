# Специфікація `packages/async/src/channels/contracts.ts`

- **Role**: `Contract`

## Символи
### `BoundedChannelFullMode`
Юніон режимів переповнення каналу (`wait` | `dropOldest` | `dropNewest` | `dropWrite`).
### `UnboundedChannelOptions`
Налаштування необмеженого каналу (`singleReader`, `singleWriter`, `allowSynchronousContinuations`).
### `PrioritizedChannelOptions`
Налаштування необмеженого пріоритетного каналу (`comparator` + базові опції необмеженого каналу).
### `BoundedChannelOptions`
Налаштування обмеженого каналу (`capacity`, `fullMode`, `onItemDropped`, `singleReader`, `singleWriter`).
### `TryReadResult`
Результат-значення `tryRead()` без булевих пасток (`{ ok: true; value } | { ok: false }`).
### `ChannelReader`
Інтерфейс споживача (`tryRead`, `tryPeek`, `waitToReadAsync`, `readAsync`, `readAllAsync`, `count`, `completion`).
### `ChannelWriter`
Інтерфейс виробника (`tryWrite`, `waitToWriteAsync`, `writeAsync`, `complete`, `tryComplete`).
### `Channel`
Повна пара `{ reader, writer }`.
