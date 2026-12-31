# Специфікація `apps/clearflow/web/src/grid/triage-engine.ts`

- **Role**: `CompositionRoot`

### `TRIAGE_COLUMNS`
Визначення колонок для `TriageGrid` та `parseClipboardPayload`.

### `toTriageRow`
Конвертує `ClearedOrderRecord` у плоский `TriageRow`.

### `createTriageEngine`
Збирає sealed Read/Write DI-конвеєр (`createGridPipelineBuilder`, `createGridContainer`, `createCoreSourceAdapter`, `StagingOverlay`, `createReadOnlyContextTrap`).

### `parseAndValidateClipboard`
Обгортка над `@nodelinq/grid/clipboard` (`parseClipboardPayload`, `detectHeaderAndMapColumns`, `prepareClipboardRows`, `validateClipboardRows`, `neutralizeFormulaCell`).

### `computeReorderRank`
Обчислює base-62 midpoint через `@nodelinq/grid/fractional`.

### `TriageEngineHandle`
Обгортка над `GridDIContainer<TriageRow>`, `StagingOverlay`, `applyServerCommitReport` та `createReadOnlyContextTrap`.

### `stageSingleIntent`
Записує одну зміну (`cell` або `reorder`) у `StagingOverlay` за $O(1)$ через `Map`.

### `collectTriageSchemaIssues`
Збирає помилки валідації імпортованого рядка за Standard Schema v1.

### `normalizeImportedRow`
Нормалізує імпортований рядок до контракту `TriageRow`.
