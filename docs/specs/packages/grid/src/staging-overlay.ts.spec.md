# Специфікація `packages/grid/src/staging-overlay.ts`

- **Role**: `CompositionRoot`

## Символи
### `createStagingOverlay`
Створює Unit-of-Work staging-сховище з поклітинковим відстеженням, стеком інверсних команд Undo/Redo, підтримкою часткового комміту `207` та rebase.
### `readRowId`
Валідує та повертає `id` рядка.
### `pushCommand`
Додає інверсну команду до `undoStack` з обмеженням глибини та очищенням `redoStack`.
### `ensureDelta`
Повертає або ініціалізує запис дельти для `rowId`.
### `pruneIfClean`
Видаляє запис дельти, якщо рядок повернувся до початкового стану.
### `setDeltaCell`
Записує або знімає клітинкову дельту `{ before, after }`.
