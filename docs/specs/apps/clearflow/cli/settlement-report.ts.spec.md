# Специфікація `apps/clearflow/cli/settlement-report.ts`

- **Role**: `CompositionRoot`

### `buildShiftSettlementReport`
Єдиний модуль із opt-in `@nodelinq/core/bridge` і `@nodelinq/async/bridge`: формує текстовий і бінарний звіт зміни (`Buffer`, `Float32Array`, `groupBy`, `chunk`, `leftJoin`, `countBy`, `aggregateBy`).

### `ShiftSettlementReport`
Структура підсумкового звіту зміни (мапи статусів/країн, `leftJoin`, типізовані буфери, NDJSON).

### `runCli`
Точка запуску CLI-скрипта для читання БД і друку JSON-звіту зміни.
