# Специфікація `packages/parallel/src/parallel-sequence.ts`

- **Role**: `CompositionRoot`

## Символи
### `createParallelSequence`
Створює `ParallelSeq<T, S, TEnv>` із SAB 2-pass ядром і `postMessage`-шляхом.
### `ParallelSerializationError`
Помилка неможливості серіалізації функції.
### `ParallelUnavailableError`
Помилка недоступності кодогенерації під `fallbackMode: 'throw'`.
### `CompiledLocalStage`
Локальне представлення стадії для однопотокового фолбеку.
### `NodeParallelSequence`
Реалізація `ParallelSeq<T, S, TEnv>`.
### `safeValidate`
Обгортка `validateSerializableFn`, що кидає `ParallelSerializationError`.
### `materializeSourceArray`
Матеріалізація джерела у масив для `postMessage` та локального фолбеку.
### `runLocalStages`
Послідовне виконання стадій при фолбеку.
### `splitChunks`
Розбиття масиву на чанки (`range` або `chunk` партиціювання).
### `lowerItemsByShape`
Знижує результат паралельного конвеєра у точну форму `ShapeDescriptor` (зберігає `Array`, `String`, `Set`, `Map`, `TypedArray`, `Buffer` навіть після `Seq`-операторів).
### `Lower`
Імпортований тип з `@nodelinq/core`.
### `ShapeDescriptor`
Імпортований тип з `@nodelinq/core`.
### `ShapeToken`
Імпортований тип з `@nodelinq/core`.
