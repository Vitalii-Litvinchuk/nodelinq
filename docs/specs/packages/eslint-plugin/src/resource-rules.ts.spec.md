# Специфікація `packages/eslint-plugin/src/resource-rules.ts`

- **Role**: `Adapter`

## Символи
### `findEnclosingBlock`
Знаходить найближчий лексичний блок для `using` декларації.
### `noEscapedUsingRule`
AST-правило виявлення витоку `using`-ресурсу через `return` або зовнішнє присвоєння за межі області дії.
### `noFloatingDisposableRule`
Type-aware правило (із явним guard на `parserServices.program`) для виявлення неповернутих/незвільнених `Disposable` та `RateLimitLease`.
