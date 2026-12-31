# Специфікація `apps/clearflow/server/domain/risk-kernel.worker-ops.ts`

- **Role**: `CompositionRoot`

### `ScoringTaskInput`
Вхідна пара `NormalizedOrder` + `PartnerAuthResult` для воркера.

### `ScoringTaskOutput`
Скорений результат ризику й маржі.

### `isHighAmount`
CSP-безпечний предикат для `parallel$.whereModule`.

### `computeWeightedRisk`
CSP-безпечний мапер для `parallel$.selectModule`.

### `riskSeed`
Початкове значення для `aggregateModule`.

### `riskAccumulate`
Локальний акумулятор для `aggregateModule`.

### `scoreOrderInWorker`
Процесор для `@nodelinq/parallel/dataflow-workers` `createWorkerTransformBlock`.

### `auditBinaryChecksum`
Процесор для `@nodelinq/parallel/dataflow-workers` `createWorkerActionBlock`.
