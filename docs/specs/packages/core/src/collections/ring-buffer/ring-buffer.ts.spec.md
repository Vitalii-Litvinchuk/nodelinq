# Специфікація `packages/core/src/collections/ring-buffer/ring-buffer.ts`

- **Role**: `Atom`

## Символи
### `DEFAULT_RING_CAPACITY`
Початкова ємність буфера (16).
### `nextPowerOfTwo`
Обчислює найменший степінь двійки >= заданого числа.
### `RingBufferImpl`
Реалізація `RingBuffer<T>` із зануленням звільнених слотів та 2x розширенням.
### `createRingBuffer`
Pure-фабрика `RingBuffer<T>`.
