# Специфікація `samples/orms/src/multi-run.ts`

- **Role**: `CompositionRoot`

## Символи
### `median`
Обчислює медіану числового масиву.
### `main`
Запускає `N` незалежних дочірніх процесів Node.js для `dist/bench-runner.js` і зводить медіану та діапазон `[min, max]` для `meanMs` і `p99Ms`.
