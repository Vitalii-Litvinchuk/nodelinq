# Специфікація `packages/eslint-plugin/src/async-primitives-rules.ts`

- **Role**: `Adapter`

## Символи
### `containsCall`
Внутрішній обхід AST для пошуку викликів за предикатом.
### `getCalleeName`
Виділяє ім’я викликаної функції або методу з AST-вузла.
### `periodicTimerRequireSignalRule`
AST-правило перевірки `AbortSignal` або явного `dispose()` для `createPeriodicTimer` / `waitForNextTickAsync`.
### `channelRequireCompleteRule`
AST-правило перевірки виклику `writer.complete()` / `tryComplete()` для уникнення вічного блокування `readAllAsync()`.
### `resiliencePipelineOrderRule`
AST-правило виявлення небезпечного порядку стратегій усередині `createResiliencePipeline(...)`.
### `dataflowFilteredLinkNullTargetRule`
AST-правило попередження про необхідність `nullTarget()` після фільтрованого `.linkTo(..., pred)`.
