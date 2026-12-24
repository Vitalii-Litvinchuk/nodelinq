# Специфікація `packages/live/src/live-view-engine.ts`

- **Role**: `CompositionRoot`

## Символи
### `LiveViewState`
Внутрішній стан одного `LiveView` (`activeKeys`, `sortKeys`, `index`, `projected`, `windowKeys`, `snapshot`, `disposed`).
### `createLiveViewEngine`
Фабрика інкрементального рушія представлення (`rebuildAll`, `applyDeltas`, `getSnapshot`, `subscribe`, `changes`, `asEnumerable`, `dispose`).
### `computeSnapshotEqual`
Порівнює масиви ключів вікна для придушення зайвих сповіщень за межами Top-K.
### `createAsyncChangesIterator`
Повертає `AsyncIterable<readonly R[]>` із підтримкою `AbortSignal` та очищенням при відміні.
### `buildParamsSnapshot`
Формує заморожений об’єкт поточних значень `LiveParam`.
### `extractWindow`
Повертає `[offset, offset + limit)` первинних ключів із `BTreeIndex` або множини активних ключів.
