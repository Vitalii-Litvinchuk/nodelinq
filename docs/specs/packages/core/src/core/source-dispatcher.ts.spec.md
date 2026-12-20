# Специфікація `src/core/source-dispatcher.ts`

- **Role**: `Atom`

## Символи
### `readSource`
Визначає `ShapeDescriptor` та повертає `SourceReader<T>` для всіх підтримуваних колекцій і рядків.
### `getTypedShape`
Повертає кешований дескриптор для конструктора `TypedArray`.
### `getStringShape`
Обирає дескриптор форми рядка за `TextUnit`.
### `createArrayReader`
Живе представлення поверх `Array` (підкласи зводяться до plain `Array`).
### `createArrayLikeReader`
Читач для `ArrayLike` об'єктів.
### `createBufferReader`
Читач для Node `Buffer`.
### `createTypedArrayReader`
Читач для всіх 14 типів `TypedArray`.
### `createStringReader`
Маршрутизатор одиниці обходу рядка.
### `createCodeUnitStringReader`
O(1) читач рядка за UTF-16 code units.
### `createCodePointStringReader`
Читач рядка за Unicode code points (`for...of`).
### `createGraphemeStringReader`
Читач рядка за графемами через `Intl.Segmenter`.
### `createSetReader`
Читач для `Set` з O(1) `size`.
### `createMapReader`
Читач для `Map` з O(1) `size` (пари `[k, v]`).
### `createSingleUseIteratorReader`
Одноразовий читач `Iterator` із захистом `SequenceConsumedError`.
### `createGenericIterableReader`
Загальний читач довільного `Iterable`.
### `isIteratorObject`
Перевіряє, чи значення є вбудованим `Iterator`.
### `isIterable`
Перевіряє наявність `[Symbol.iterator]`.
### `isArrayLike`
Перевіряє наявність цілочисельного `length >= 0`.
