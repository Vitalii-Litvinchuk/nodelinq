# Специфікація `samples/studio/src/lib/CodePlayground.tsx`

- **Role**: `CompositionRoot`

## Символи
### `CodePlaygroundProps`
Властивості інтерактивного редактора (`label`, `initialCode`, `scope`, `onReset?`).
### `CodePlayground`
Легкий редагований блок коду (`<textarea>` + `Ctrl+Enter` / `Run` / `Reset`) без важких зовнішніх редакторів — виконує JS-приклад у браузері над реальними даними через `new AsyncFunction(...)` і показує результат та час у `ms`.
### `formatResult`
Форматує значення результату (включно з `Map`, `Set`, `TypedArray`, `Seq`) у читабельний рядок.
### `AsyncFunction`
Конструктор асинхронних функцій для локального виконання редагованого прикладу в ізольованому scope.
### `TokenKind`
Тип синтаксичного токена (`plain` | `comment` | `string` | `keyword` | `number` | `call`).
### `CodeToken`
Одна пара `(kind, text)` для безпечного рендерингу підсвітки без `innerHTML`.
### `tokenizeCode`
Легкий однопрохідний токенізатор JS для підсвітки коду поверх `<textarea>`.
