# Специфікація `packages/eslint-plugin/src/grid-pipeline-rules.ts`

- **Role**: `CompositionRoot`

## Символи
### `pipelineStageOrderRule`
Правило `@nodelinq/pipeline-stage-order`: перевіряє монотонність порядку етапів Read/Write (включно з ланцюжками білдера і масивами `stages`) із suggestion.
### `requireMandatoryStagesRule`
Правило `@nodelinq/require-mandatory-stages`: забороняє `null`/`undefined` і вироджені no-op заглушки `(x) => x` для обов’язкових DI-токенів і етапів.
### `noBrandForgeryRule`
Правило `@nodelinq/no-brand-forgery`: забороняє приведення до брендованих типів конвеєра (`as SanitizedBatch` тощо) й `@ts-expect-error` на `.build()`.
### `diContractSealedOutputRule`
Правило `@nodelinq/di-contract-sealed-output`: захищає `executeRead()` / `ViewModelProjector` від мутабельних результатів та DOM-ін’єкцій у headless-етапи.
### `createTypeContextHelpers`
Внутрішні утиліти без runtime-залежностей для доступу до `parserServices` та AST-обходу.
### `LooseAstNode`
Мінімальний AST-вузол без зовнішньої залежності від `@typescript-eslint/utils`.
### `GridRuleContext`
Контекст ESLint-правил для перевірки конвеєра `@nodelinq/grid`.
### `getPropName`
Витягує ім’я властивості з `MemberExpression` або `Property`.
### `extractStageRank`
Визначає числовий ранг етапу Read/Write конвеєра з вузла AST.
### `isDegenerateNoopExpr`
Перевіряє, чи є вираз тривіальною заглушкою `(x) => x`.
### `collectBrandNames`
Збирає назви брендованих типів `@nodelinq/grid` у типових анотаціях і приведеннях.
### `isHeadlessStageObject`
Перевіряє, чи описує AST-об’єкт headless-етап DI-конвеєра (`__stageRank` / `execute`), забороняючи в ньому браузерні DOM API.
