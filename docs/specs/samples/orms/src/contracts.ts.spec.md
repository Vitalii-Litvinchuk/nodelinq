# Специфікація `samples/orms/src/contracts.ts`

- **Role**: `Contract`

## Символи
### `OrderEventMetadata`
Структура JSON/JSONB поля `metadata`.
### `OrderEventRow`
Повна 20-колонкова модель рядка `order_events`.
### `OrderEventLightRow`
Проєкція з 5 легких колонок (без `notes` і `metadata`) для W4 pushdown.
### `OrderEventDto`
Вихідний DTO після фільтрації та трансформації.
### `AggregateSummary`
Зведена контрольна структура (count, totalCents, avgRisk, byCountry).
### `DatasetProfile`
Профіль корисного навантаження (`standard` | `toast`).
### `ScaleName`
Масштаб набору даних (`s` | `m` | `l`).
### `AllocationReport`
Результат Проходу B (`HeapProfiler` + `GC` + `v8` + `external` + `topCallFrames`).
### `BenchEntryReport`
Результат одного сценарію Проходу A (`tinybench`).
### `SqliteDriverContext`
Контекст підключення `node:sqlite` (`DatabaseSync` + preloaded rows).
### `WorkloadsContext`
Контекст виконання сценаріїв W1–W6.
### `RawSqliteOrderEventRow`
Сирий рядок таблиці `order_events` у форматі `node:sqlite` (`0/1` integer flags та JSON-рядок `metadata`).
### `GroupedCountrySummary`
Зведений запис групування за країною для W6 (`country`, `count`, `topTotalCents`).
