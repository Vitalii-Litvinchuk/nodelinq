# Специфікація `src/config/linq.config.ts`

- **Role**: `Config`

## Символи
### `ShapeKind`
Закрита множина типів форм (`array`, `array-ro`, `string`, `set`, `set-ro`, `map`, `map-ro`, `typed`, `buffer`, `iterator`).

### `TextUnit`
Одиниця обходу рядка (`code-point`, `code-unit`, `grapheme`).

### `NumericPolicy`
Явна політика обробки дробових чисел і переповнення в цілочисельних формах (`native`, `truncate`, `round`, `floor`, `ceil`, `clamp`, `throw`).

### `StageKind`
Дискримінант стадій плоского конвеєра (`where`, `select`, `selectMany`, `let`, `skip`, `take`, `skipWhile`, `takeWhile`, `distinct`, `distinctBy`, `reverse`, `shuffle`, `concat`, `numeric`, `index`, `zip`, `join`, `leftJoin`, `rightJoin`, `groupBy`, `chunk`, `order`).

### `ConflictPolicy`
Політика обробки конфліктів імен у мості (`warn`, `throw`).

### `ResultKind`
Дискримінант стану для результатів перевірок (`ok`, `err`).

### `BRIDGE_CONFIG`
Налаштування моста: версія, глобальний символ-маркер, імена властивостей, коди попереджень і змінних оточення.

### `INTEGER_BOUNDS`
Мінімальні та максимальні значення для кожного цілочисельного `TypedArray` і `Buffer`.

### `INTEGER_TYPED_NAMES`
Множина імен конструкторів цілочисельних `TypedArray`.

### `BIGINT_TYPED_NAMES`
Множина імен конструкторів `BigInt64Array` / `BigUint64Array`.

### `NARROW_FLOAT_TYPED_NAMES`
Множина імен конструкторів вузьких float `TypedArray` (`Float16Array`, `Float32Array`), для яких доступна недеструктивна діагностика `NODELINQ_LOSSY_FLOAT`.

### `DEFAULT_SHAPES`
Канонічні заморожені дескриптори базових форм.

### `MESSAGES`
Каталог англомовних повідомлень для помилок і попереджень.
