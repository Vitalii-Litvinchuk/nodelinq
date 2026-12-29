# Специфікація `packages/live/src/channels-bridge/from-channel-reader.ts`

- **Role**: `Adapter`

## Символи
### `defaultApplyBatch`
Застосовує зібраний пакет елементів до колекції всередині `collection.batch()`.
### `fromChannelReader`
Підключає `ReadableChannelLike<T>` до `LiveCollection` із batch-drain через `tryRead()`.
