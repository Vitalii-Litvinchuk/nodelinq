# Специфікація `src/core/sequence.ts`

- **Role**: `CompositionRoot`

## Символи
### `createSequence`
Фабрика `Seq<T, S>` (`LinqSequence`), що об'єднує `readSource`, `optimizeStages`, `runPipeline`, `lowerToShape`, `sortValues` та `createHashLookup`.
### `isLinqSequence`
Перевіряє, чи об'єкт уже є `LinqSequence` (для ідемпотентного `.$.$`).
### `createEmptySequence`
Створює порожню послідовність заданої форми.
### `createRangeSequence`
Створює послідовність цілих чисел `[start, start + count)`.
### `createRepeatSequence`
Створює послідовність із `count` повторів значення.
### `SequenceMode`
Внутрішній режим зниження (`standard`, `group-map`, `chunk-array`).
### `resolveTokenShape`
Перетворює конструктор-токен `.as()`/`.to()` у `ShapeDescriptor`.
### `LinqSequence`
Внутрішній клас-реалізація `IOrderedSeq<T, S>` з фіксованою формою полів для V8.
### `defineSequenceMethod`
Додає опціональний метод розширення (`.asAsync()`, `.asParallel()`) на `LinqSequence.prototype` без циклічних залежностей.
### `deleteSequenceMethod`
Видаляє зареєстрований метод розширення з `LinqSequence.prototype`.
### `formatInspectItem`
Форматує елемент для `[Symbol.for('nodejs.util.inspect.custom')]()` через `process.getBuiltinModule('node:util')` у Node.js із безпечним фолбеком `String(value)` у браузері.
