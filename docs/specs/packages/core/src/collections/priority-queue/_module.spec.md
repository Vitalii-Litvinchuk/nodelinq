# Модульна специфікація `packages/core/src/collections/priority-queue/` (`_module.spec.md`)

- **Origin**: `PreExisting`
- **InheritanceMode**: `StrictCanonical`
- **BoundedContext**: 4-арна мін-купа `PriorityQueue` із SoA layout (`@nodelinq/core/collections/priority-queue`)

## [MEMORY & RUNTIME SPEC]
- 4-арне дерево (`parent = (i - 1) >>> 2`, `firstChild = (i << 2) + 1`) із двома щільними масивами `elements` і `priorities` (`Float64Array` за `numericPriority: true`).
- O(n) bottom-up Floyd heapify для масової ініціалізації та `enqueueRange()`.
- Обнулення звільнених слотів `elements[count] = undefined` при `dequeue` / `remove` / `clear`.
