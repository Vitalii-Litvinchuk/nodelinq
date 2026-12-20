# Специфікація `packages/async/src/batch-helpers.ts`

- **Role**: `CompositionRoot`

## Символи
### `isThenable`
Перевіряє, чи значення є thenable/Promise (для синхронного fast-path).
### `mapBoundedConcurrency`
Обробляє батч із обмеженою конкурентністю (`ordered: true | false`) та перевіркою `AbortSignal`.
