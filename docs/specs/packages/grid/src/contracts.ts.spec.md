# Специфікація `packages/grid/src/contracts.ts`

- **Role**: `Contract`

## Символи
### `RowId`
Ідентифікатор рядка (`string | number`).
### `ColumnId`
Ідентифікатор колонки (`string`).
### `ViewMode`
Режим подання гріда (`table` | `cards`).
### `ColumnPriority`
Пріоритет колонки при адаптивному приховуванні (`primary` | `secondary` | `tertiary`).
### `Brand`
Фантомний бренд типу, що стирається під час компіляції.
### `DeepReadonly`
Рекурсивний read-only тип даних для display-only шару.
### `RawCollection`
Вихідна колекція з етапу R1 (`SourceAdapter`).
### `SealedStagingOverlay`
Безпечний публічний фасад `StagingOverlay` на `SealedGridEngine`/`GridDIContainer` (читання + `undo`/`redo`/`discardAll` без прямих `stage*` мутаторів).
### `MergedCollection`
Колекція після накладання `StagingOverlay` на етапі R2.
### `QueriedSequence`
Відфільтрована й відсортована послідовність етапу R3.
### `WindowedSlice`
Видиме вікно рядків після етапу віртуалізації R4.
### `FrozenGridSnapshot`
Запечатаний фінальний контракт етапу R5.
### `RawMutationBatch`
Нормалізований пакет намірів на вході W1.
### `SanitizedBatch`
Брендований пакет після обов’язкової санітизації W2.
### `ValidatedBatch`
Брендований пакет після veto-only валідації W3.
### `StagedBatch`
Брендований пакет після запису у `StagingOverlay` (W4).
### `WriteReceipt`
Звіт коміту з транспорту W5 (включно з частковою відмовою).
### `SealedWriteResult`
Запечатаний результат запису з етапу W6.
### `CellRenderContext`
Глибоко незмінний контекст для `renderCell`/`renderCard` без мутаторів.
### `ColumnDef`
Опис колонки Data Grid (id, label, priority, type, editable, synonyms).
### `StandardSchemaV1`
Мінімальний структурний контракт Standard Schema v1 (`~standard.validate`).
### `CellDelta`
Поклітинкова дельта `{ before, after }`.
### `StagedRowDelta`
Дельта рядка у `StagingOverlay` (`created`, `deleted`, `rank`, `cells`).
### `StagingSummary`
Підсумок незбережених змін (`created`, `updated`, `deleted`).
### `RowError`
Помилка валідації чи серверного коміту на рівні рядка.
### `BatchCommitReport`
Звіт часткового або повного комміту (`succeededIds`, `failed`).
### `ConflictEntry`
Конфлікт 3-way rebase `(rowId, columnId, baseValue, stagedValue, incomingValue)`.
### `InverseCommand`
Елемент стеку Undo/Redo.
### `GridRowView`
Публічне представлення рядка для рендеру в UI.
### `MutationIntent`
Операція запису на вході W1 (`cell`, `create`, `delete`, `restore`, `reorder`, `paste`).
### `PipelineFlags`
Стан прапорців Typestate-білдера.
### `ReadStageBase`
Базовий контракт Read-етапу з фантомним рангом.
### `WriteStageBase`
Базовий контракт Write-етапу з фантомним рангом.
### `SourceAdapter`
Контракт етапу R1.
### `OverlayMergerStage`
Контракт етапу R2.
### `QueryStage`
Контракт етапу R3.
### `ViewportStage`
Контракт етапу R4.
### `ViewModelProjector`
Контракт етапу R5.
### `InputIngressStage`
Контракт етапу W1.
### `SanitizerStage`
Контракт етапу W2.
### `ValidatorStage`
Контракт етапу W3.
### `BatchStagingStage`
Контракт етапу W4.
### `CommitTransportStage`
Контракт етапу W5.
### `TelemetryAndA11yStage`
Контракт етапу W6.
### `GridPipelineBuilder`
Typestate-білдер, що гарантує порядок етапів при компіляції.
### `SealedGridEngine`
Запечатаний рушій Read/Write конвеєрів.
### `GridDIContainer`
Scoped DI-контейнер (`Disposable`).
### `StagingOverlay`
Контракт Unit-of-Work staging-шару.
### `ClipboardFormat`
Розпізнаний формат буфера обміну.
### `ClipboardPayloadInput`
Сирі MIME-поля з `ClipboardEvent`.
### `ClipboardColumnMapping`
Зіставлення індексу колонки буфера з `ColumnId`.
### `ClipboardSanitizeIssue`
Попередження CWE-1236 або помилка парсингу/валідації на клітинці.
### `LocaleNumberMode`
Режим розпізнавання локалізованих чисел (`auto` | `us` | `eu`).
### `ParsedClipboardResult`
Проміжна 2D-матриця та метадані визначеного формату.
### `ValidatedClipboardImport`
Підготовлені до вставки рядки, мапінги й перелік проблем.
### `CoreAdapterInput`
Вхідний тип для `createCoreSourceAdapter` (`readonly TRow[] | Seq<TRow, ArrayShape>`).
