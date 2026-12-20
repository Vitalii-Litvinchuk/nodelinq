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
