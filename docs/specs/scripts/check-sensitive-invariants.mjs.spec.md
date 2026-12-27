# Специфікація `scripts/check-sensitive-invariants.mjs`

- **Role**: `CompositionRoot`

## Символи
### `stripCommentsAndStrings`
Очищує початковий TS-код від коментарів і рядкових літералів для безпечного пошуку заборонених синтаксичних конструкцій.
### `collectSourceFiles`
Рекурсивно збирає `.ts`/`.tsx` файли у заданому каталозі, пропускаючи `dist/` та `node_modules/`.
### `checkPrototypeAndSyntaxInvariants`
Перевіряє відсутність мутацій прототипів у default-експортах, захист інваріантів V8 у `./bridge*` та дотримання `erasableSyntaxOnly: true`.
### `checkPackageIsolation`
Перевіряє нульові runtime-залежності у `core`/`eslint-plugin`, ізоляцію `@nodelinq/grid` та відсутність `scripts`/джерельних тек у `"files"`.
### `checkGridEslintDogfood`
Запускає `@nodelinq/eslint-plugin` (`configs.grid`) поверх `packages/grid/src/`, `samples/studio/src/grid/` і `LiveTab.tsx`.
### `main`
Точка входу перевірки чутливих інваріантів перед комітом і пушем.
