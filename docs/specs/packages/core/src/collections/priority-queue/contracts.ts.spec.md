# Специфікація `packages/core/src/collections/priority-queue/contracts.ts`

- **Role**: `Contract`

## Символи
### `PriorityQueueComparator`
Компаратор порівняння пріоритетів `(a, b) => number`.
### `PriorityQueueOptions`
Опції створення черги (`initialCapacity`, `comparator`, `numericPriority`, `initialItems`).
### `PriorityPeekResult`
Дискримінований результат `tryPeek` / `tryDequeue`.
### `PriorityRemoveResult`
Дискримінований результат `remove`.
### `PriorityQueue`
Інтерфейс 4-арної мін-купи `PriorityQueue<T, P>`.
