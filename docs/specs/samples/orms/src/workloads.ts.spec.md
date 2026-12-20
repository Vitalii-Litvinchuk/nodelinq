# Специфікація `samples/orms/src/workloads.ts`

- **Role**: `CompositionRoot`

## Символи
### `WorkloadEntry`
Опис одного тестового/бенчмаркового сценарію (`name`, `workload`, `run`).
### `createSqliteWorkloads`
Будує повний набір сценаріїв W1, W2, W3, W4 та W6 для всіх базових ліній (`for`, `Array`, ES2025 `Iterator`), сирого `node:sqlite`, **Kysely**, **Drizzle ORM** і `@nodelinq/core` / `@nodelinq/async`.
### `summarizeDtos`
Зводить масив `OrderEventDto` у детерміновану контрольну структуру `AggregateSummary`.
### `summarizeRows`
Зводить відфільтровані рядки у `AggregateSummary`.
### `roundRisk`
Округлює суму ризиків для точного порівняння чисел з рухомою комою.
### `parseScaleArg`
Читає параметр масштабу (`s`/`m`/`l`) із CLI-аргументів.
### `parseProfileArg`
Читає профіль (`standard`/`toast`) із CLI-аргументів.
