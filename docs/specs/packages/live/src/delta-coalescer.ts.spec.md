# Специфікація `packages/live/src/delta-coalescer.ts`

- **Role**: `Atom`

## Символи
### `coalesceDeltas`
Зливає послідовність дельт у межах одного `batch()` по первинному ключу: `insert+update -> insert`, `insert+delete -> noop`, `update+update -> update`, `update+delete -> delete`.
### `mergeOneDelta`
Застосовує правило злиття однієї нової дельти до вже наявного запису в `Map`.
