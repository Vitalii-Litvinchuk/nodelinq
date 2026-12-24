# Специфікація `packages/async/src/index.ts`

- **Role**: `CompositionRoot`

## Символи
### `async$`
Функція підняття джерела в `AsyncSeq<T, S>`.
### `async`
Зіставлення імені `async$` для парсера символів.
### `AsyncBridgeState`
Внутрішній стан зареєстрованого async-моста на `globalThis`.
### `asAsyncEnumerable`
Канонічний синонім `async$()`.
### `AsyncLinq`
Статичний фасад (`from`, `fromBatches`).
### `asyncFromBatches`
Публічна фабрика для курсорів і драйверів, які вже віддають батчі-масиви (`postgres.js .cursor()`, `pg-cursor` read-loops).
### `installAsyncBridge`
Встановлює `asEnumerable` і `$` (або `linq`) на `%AsyncIteratorPrototype%` і `Readable.prototype`.
### `uninstallAsyncBridge`
Видаляє async-міст для тестів.
### `registerAsyncExtension`
Додає `.asAsync(batchSize?)` на `LinqSequence.prototype` для прямого чейнінгу з `@nodelinq/core`.
### `unregisterAsyncExtension`
Видаляє `.asAsync()` з `LinqSequence.prototype`.
### `getNodeReadableCtor`
Повертає `node:stream.Readable` через `process.getBuiltinModule('node:stream')` у Node.js або `undefined` у браузері для безпечної установки async-моста.
