# Специфікація `packages/eslint-plugin/src/lossy-integer-conversion.ts`

- **Role**: `CompositionRoot`

## Символи
### `lossyIntegerConversionRule`
ESLint v9+ / Oxlint правило `lossy-integer-conversion`.
### `RuleOptions`
Типізовані опції правила.
### `AstNode`
Мінімальна типізація AST-вузла.
### `TargetKind`
Опис виявленої цілочисельної форми.
### `RuleContextLike`
Мінімальний контракт ESLint/Oxlint контексту.
### `getIntegerTargetName`
Визначає цілочисельну форму (typed або untyped).
### `detectTypedTarget`
Перевіряє TS-тип через `parserServices`.
### `extractCtorFromTypeText`
Витягує ім'я цілочисельного конструктора з тексту TS-типу.
### `isTrackedCtorName`
Перевіряє належність імені до відстежуваних конструкторів.
### `detectUntypedTarget`
Відстежує ланцюги у JS/Oxlint режимі.
### `resolveConstInit`
Резолвить ініціалізатор локального `const`.
### `hasExplicitNumericPolicy`
Перевіряє наявність `.numeric(policy != 'native')`.
### `isCallbackRisky`
Перевіряє тіло callback-функції на ризик втрати точності.
### `isCallResultSafeInteger`
Визначає явні цілочисельні приведення (`Math.round/floor/ceil/trunc`, `| 0`, `>>> 0`).
### `isRiskyExpression`
Перевіряє вираз на дробові операції або літеральне переповнення.
### `isFractionalLiteral`
Перевіряє, чи є вузол дробовим числовим літералом.
### `buildSuggestions`
Формує 4 ESLint Suggestions для `.numeric(...)`.
