# Специфікація `packages/core/src/collections/priority-queue/heap-ops.ts`

- **Role**: `Adapter`

## Символи
### `HeapStorage`
Внутрішній SoA-стан буферів елементів і пріоритетів.
### `compareDefault`
Порівняння за замовчуванням для чисел, рядків, bigint та Date.
### `comparePriority`
Внутрішній диспетчер компаратора або стандартного порівняння.
### `ensureHeapCapacity`
2x розширення буферів `elements` і `priorities`.
### `siftUp`
Підняття елемента вгору за 4-арним інваріантом.
### `siftDown`
Опускання елемента вниз за 4-ма нащадками.
### `heapifyBottomUp`
Лінійна побудова 4-арної купи за алгоритмом Флойда.
