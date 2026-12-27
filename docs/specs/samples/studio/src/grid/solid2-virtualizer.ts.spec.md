# Специфікація `samples/studio/src/grid/solid2-virtualizer.ts`

- **Role**: `Adapter`

## Символи
### `Solid2VirtualizerOptions`
Опції адаптера `@tanstack/virtual-core` під Solid 2.0 (`getScrollElement`, `count`, `estimateSize`, `lanes`, `getItemKey`, `getPinnedIndices`).
### `Solid2VirtualizerHandle`
Повернутий інтерфейс віртуалізатора (`virtualItems`, `totalSize`, `measureElement`, `scrollToIndex`, `updateOptions`).
### `createSolid2Virtualizer`
Створює та синхронізує екземпляр `Virtualizer` із `laneAssignmentMode: 'measured'`, піксельним `overscan` та закріпленням індексів у `rangeExtractor`.
