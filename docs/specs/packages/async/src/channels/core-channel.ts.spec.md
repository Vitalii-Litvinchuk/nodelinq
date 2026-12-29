# Специфікація `packages/async/src/channels/core-channel.ts`

- **Role**: `Atom`

## Символи
### `ChannelBuffer`
Внутрішній інтерфейс буфера каналу (FIFO `RingBuffer` або `PriorityQueue`).
### `ReadWaiter`
Очікувач читання або `waitToReadAsync` із прапорцем готовності та відпискою від `AbortSignal`.
### `WriteWaiter`
Очікувач запису в обмежений канал у режимі `'wait'`.
### `ChannelEngineConfig`
Внутрішня конфігурація движка каналу (`capacity` або `Infinity`, `fullMode`, `singleReader`, `singleWriter`, `onItemDropped`, `createBuffer`).
### `createChannelCore`
Спільне ядро обмеженого, необмеженого та пріоритетного каналів.
