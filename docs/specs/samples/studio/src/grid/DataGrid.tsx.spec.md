# Специфікація `samples/studio/src/grid/DataGrid.tsx`

- **Role**: `CompositionRoot`

## Символи
### `SelectTriggerMode`
Режим відкриття `<select>` у клітинці (`'instant' | 'auto-open' | 'manual'`).
### `resolveCellOptions`
Додає поточне значення клітинки до списку `<option>`, якщо його не було у статичному списку опцій колонки.
### `GridColumn`
Розширення `ColumnDef<TRow>` із UI-метаданими (`format`, `options`, `selectTrigger`).
### `GridRowItem`
Модель рядка відображення в `createProjection` (уключно з ізольованим Ghost-рядком створення).
### `DataGridProps`
Вхідні властивості адаптивного `DataGrid` (`columns`, `engine`, `nextId`, `schema`, `selectTrigger`, `renderPreview`, `simulatePartialError`, `onTogglePartialError`, `title`).
### `useGridContainer`
Хук доступу до скоупленого DI-контейнера `@nodelinq/grid` через Solid 2.0 `createContext`.
### `DataGrid`
Головний компонент адаптивної таблиці / карткової сітки (Ghost-рядок, inline CRUD, tombstone, Selection/Commit плаваюча панель, DnD, HoverPreview, `Ctrl+V` paste).

### `RowOrigin`
Походження рядка гріда (`ghost` | `real`).

### `RowSyncState`
Стан синхронізації рядка в Unit-of-Work (`clean` | `created` | `dirty` | `deleted` | `pending`).

### `ErrorSimulationMode`
Режим симуляції помилок збереження (`normal` | `partial-207`).
