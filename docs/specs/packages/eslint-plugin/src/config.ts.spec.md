# Специфікація `packages/eslint-plugin/src/config.ts`

- **Role**: `Config`

## Символи
### `INTEGER_CTORS`
Множина імен конструкторів цілочисельних `TypedArray`.
### `FLOAT_CTORS`
Множина імен конструкторів `Float32Array` / `Float16Array`.
### `INTEGER_BOUNDS`
Межі діапазонів для перевірки літерального переповнення.
### `RISKY_MATH_METHODS`
Множина методів `Math`, які можуть повернути дробове значення.
### `SAFE_MATH_METHODS`
Множина методів `Math`, які гарантують ціле значення.
### `SUGGESTION_POLICIES`
Список 4 явних політик для ESLint Suggestions (`truncate`, `round`, `clamp`, `throw`).
### `RULE_MESSAGES`
Каталог англомовних повідомлень правила і suggestions.
### `GRID_PIPELINE_BRANDS`
Захищені фантомні бренди етапів Data Grid конвеєра.
### `BUILDER_WRITE_METHOD_RANKS`
Канонічні числові ранги методів білдера `withSanitizer`..`withTelemetry`.
### `RENDER_CALLBACK_REGEX`
Регулярний вираз для розпізнавання display-only `render*`-колбеків.
### `RENDER_CALLBACK_TYPES`
Множина TS-імен типів render-колбеків (`CellRenderer`, `HeaderRenderer`, `RowRenderer`, `CardRenderer`, `PreviewRenderer`).
### `MUTATING_COLLECTION_METHODS`
Множина мутуючих методів масивів і колекцій, заборонених у render-колбеках.
