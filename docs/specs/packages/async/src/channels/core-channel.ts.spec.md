# Специфікація `packages/async/src/channels/core-channel.ts`

- **Role**: `Atom`

## Символи
### `ReadWaiter`
Очікувач читання або `waitToReadAsync` із прапорцем готовності та відпискою від `AbortSignal`.
### `WriteWaiter`
Очікувач запису в обмежений канал у режимі `'wait'`.
### `ChannelEngineConfig`
Внутрішня конфігурація движка каналу (`capacity` або `Infinity`, `fullMode`, `singleReader`, `singleWriter`, `onItemDropped`).
### `createChannelCore`
Спільне ядро обмеженого й необмеженого каналів поверх `RingBuffer<T>`.
