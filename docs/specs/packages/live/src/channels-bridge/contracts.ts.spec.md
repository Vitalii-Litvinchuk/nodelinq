# Специфікація `packages/live/src/channels-bridge/contracts.ts`

- **Role**: `Contract`

## Символи
### `ChannelBridgeTryReadResult`
Структурний результат синхронного `tryRead()`.
### `ReadableChannelLike`
Структурний duck-type читача каналу (0 залежностей на `@nodelinq/async`).
### `ChannelBridgeTarget`
Мінімальний інтерфейс цільової реактивної колекції (`setMany`, `batch`).
### `ChannelBridgeOptions`
Опції коалесценції (`signal`, `coalesceMs`, `coalesceRaf`, `applyBatch`, `onError`).
### `ChannelBridgeHandle`
Хендл підписки (`done`, `dispose`, `[Symbol.dispose]`).
