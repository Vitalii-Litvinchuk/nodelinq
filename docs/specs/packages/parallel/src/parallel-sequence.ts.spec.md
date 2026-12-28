# Специфікація `packages/parallel/src/parallel-sequence.ts`

- **Role**: `CompositionRoot`

## Символи
### `createParallelSequence`
Створює `ParallelSeq<T, S, TEnv>` із `SharedArrayBuffer` 2-pass ядром, `postMessage`-шляхом та CSP-сумісними модульними стадіями.
### `ParallelSerializationError`
Помилка неможливості серіалізації або захоплення зовнішнього замикання у callback-функції.
### `ParallelUnavailableError`
Помилка недоступності кодогенерації під `fallbackMode: 'throw'`.
### `CompiledLocalStage`
Скомпільована локальна стадія (ізольована або модульна) для однопотокового шляху.
### `NodeParallelSequence`
Реалізація `ParallelSeq<T, S, TEnv>`.
### `safeValidate`
Обгортка `validateSerializableFn`, що кидає `ParallelSerializationError`.
### `toModuleHref`
Нормалізує `string | URL` модуля воркера до валідного ESM `href`.
### `resolveLocalStages`
Готує масив ізольованих чи модульних стадій перед виконанням (гарантуючи однакове виявлення захоплених замикань на будь-якому розмірі масиву).
### `materializeSourceArray`
Матеріалізація джерела у масив для `postMessage` та локального фолбеку.
### `runLocalStages`
Послідовне виконання вже скомпільованих локальних стадій без додаткових алокацій на елемент.
### `splitChunks`
Розбиття масиву на чанки (`range` або `chunk` партиціювання).
### `lowerItemsByShape`
Знижує результат паралельного конвеєра у точну форму `ShapeDescriptor`.
### `applyLocalNumericPolicy`
Застосовує `NumericPolicy` у локальному шляху при зниженні `TypedArray`.
### `Lower`
Імпортований тип з `@nodelinq/core`.
### `ShapeDescriptor`
Імпортований тип з `@nodelinq/core`.
### `ShapeToken`
Імпортований тип з `@nodelinq/core`.
