# Специфікація `scripts/verify-tree-shaking.mjs`

- **Role**: `CompositionRoot`

## Символи
### `verifyTarballWithPublintAndAttw`
Перевіряє кожен упакований `.tgz` через `publint` і `@arethetypeswrong/cli` (`attw`).
### `verifyZeroRetention`
Перевіряє через `esbuild`, що порожні побічні імпорти `import '@nodelinq/pkg/subpath';` дають рівно 0 байтів вихідного бандла.
### `verifyCrossIsolationAndBudgets`
Перевіряє матрицю заборонених модулів у `metafile.inputs` та мініфікований `gzip`-бюджет кожного автономного subpath-експорту, а також відсутність `tslib`/`__using` і `Object.create(null)`.
### `main`
Точка входу перевірки tree-shaking і бандл-бюджетів поверх реальних `npm pack` тарболів.
