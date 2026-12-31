# Специфікація `apps/clearflow/server/pipeline/decision-committer.ts`

- **Role**: `CompositionRoot`

### `commitDecisionBatch`
Виконує пакетний коміт рішень оператора з перевіркою `expectedVersion`, повертаючи чесний HTTP `200` або `207 Multi-Status` і синхронізуючи `LiveTriageHub` та `ClearingMesh.submitSettlement`.

### `CommitDecisionDeps`
Інжектовані залежності `repo`, `hub`, `onSettled`, `nowMs` для `commitDecisionBatch`.
