# Специфікація `packages/grid/src/pipeline-kernel.ts`

- **Role**: `CompositionRoot`

## Символи
### `PipelineInvariantError`
Помилка порушення порядку етапів або підміни обов’язкового етапу на заглушку.
### `GridRenderMutationError`
Помилка DEV-пастки при спробі мутувати `CellRenderContext`.
### `createReadOnlyContextTrap`
Обгортає контекст рендеру в write-trapping Proxy (лише в dev-режимі).
### `sealGridStages`
Верифікує фактичний топологічний порядок етапів та виявляє вироджені no-op реалізації.
### `createGridPipelineBuilder`
Фабрика Typestate-білдера Read/Write конвеєра.
### `createGridContainer`
Створює scoped DI-контейнер із детермінованим `[Symbol.dispose]()`.
### `createCoreSourceAdapter`
Адаптер `@nodelinq/core` для етапу R1.
### `createLiveSourceAdapter`
Адаптер `@nodelinq/live` (`LiveCollection` / `LiveView`) для етапу R1.
### `defineOverlayMergerStage`
Фабрика етапу R2 без ручних приведень брендованих типів.
### `defineQueryStage`
Фабрика етапу R3 без ручних приведень брендованих типів.
### `defineViewportStage`
Фабрика етапу R4 без ручних приведень брендованих типів.
### `defineSanitizerStage`
Фабрика етапу W2 без ручних приведень брендованих типів.
### `defineValidatorStage`
Фабрика етапу W3 без ручних приведень брендованих типів.
### `defineBatchStagingStage`
Фабрика етапу W4 без ручних приведень брендованих типів.
### `defineCommitTransportStage`
Фабрика етапу W5 без ручних приведень брендованих типів.
### `defineTelemetryStage`
Фабрика етапу W6 без ручних приведень брендованих типів.
### `stampBrand`
Внутрішній інкапсулятор брендування всередині ядра `@nodelinq/grid`.
### `isDevRuntime`
Перевіряє, чи поточне середовище не `production`.
### `looksDegenerateNoop`
Виявляє тривіальні `x => x` заглушки обов’язкових Write-етапів у `seal()`.
