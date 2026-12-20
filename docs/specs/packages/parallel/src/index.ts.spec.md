# Специфікація `packages/parallel/src/index.ts`

- **Role**: `CompositionRoot`

## Символи
### `parallel$`
Функція підняття колекції у `ParallelSeq<T, S, TEnv>`.
### `parallel`
Зіставлення імені `parallel$` для парсера символів.
### `ParallelElementOf`
Типовий помічник виведення елемента джерела для `parallel$()`.
### `asParallel`
Канонічний синонім `parallel$()`.
### `ParallelSerializationError`
Помилка неможливості серіалізації функції для воркера.
### `ParallelUnavailableError`
Помилка недоступності кодогенерації під `fallbackMode: 'throw'`.
### `disposeWorkerPool`
Реекспорт завершення пулу.
### `registerParallelExtension`
Додає `.asParallel(options?)` на `LinqSequence.prototype` для прямого чейнінгу з `@nodelinq/core`.
### `unregisterParallelExtension`
Видаляє `.asParallel()` з `LinqSequence.prototype`.
### `ArrayShape`
Імпортований тип з `@nodelinq/core`.
### `ShapeOfSource`
Імпортований тип з `@nodelinq/core`.
