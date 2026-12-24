# Специфікація `packages/async/src/async-sequence.ts`

- **Role**: `CompositionRoot`

## Символи
### `createAsyncSequence`
Створює `AsyncSeq<T, S>` поверх `AsyncIterable`, `Readable`, або будь-якої sync колекції.
### `createBatchedAsyncSequence`
Створює `AsyncSeq<T, AsyncIteratorShape>` напряму з потоку батчів `AsyncIterable<readonly T[]> | Iterable<readonly T[]>` без розкладання в по-елементний `async function*` (економія ~20% алокацій на `postgres.js .cursor()`).
### `isAsyncSequence`
Перевіряє бренд `AsyncLinqSequence`.
### `BatchedAsyncSequence`
Реалізація `AsyncSeq<T, S>` із мікробатчами та `Symbol.asyncDispose`.
### `AsyncShapeMeta`
Дискримінований опис форми (`async-iterator`, `readable`, `material`).
### `IEqualityComparer`
Імпортований тип з `@nodelinq/core`.
### `Lower`
Імпортований тип з `@nodelinq/core`.
### `NumericPolicy`
Імпортований тип з `@nodelinq/core`.
### `ShapeDescriptor`
Імпортований тип з `@nodelinq/core`.
### `ShapeOfToken`
Імпортований тип з `@nodelinq/core`.
### `ShapeToken`
Імпортований тип з `@nodelinq/core`.
### `shapeToToken`
Відображає `ShapeDescriptor` у відповідний конструктор-токен (із browser-safe фолбеком `Uint8Array`, коли `Buffer` відсутній).
### `getNodeReadableCtor`
Ледачо повертає `node:stream.Readable` через `process.getBuiltinModule('node:stream')` у Node.js або `undefined` у браузері.
### `ReadableConstructor`
Псевдонім типу `typeof Readable` для безпечного звуження без runtime-імпорту.
### `isAsyncIterable`
Перевіряє наявність `[Symbol.asyncIterator]`.
### `isIterable`
Перевіряє наявність `[Symbol.iterator]`.
