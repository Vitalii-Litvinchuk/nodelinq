# Специфікація `src/contracts/linq.types.ts`

- **Role**: `Contract`

## Символи
### `ShapeKind`
Тип значення форми з `linq.config.ts`.
### `TextUnit`
Тип одиниці обходу рядка.
### `NumericPolicy`
Тип політики цілочисельного перетворення.
### `StageKind`
Тип стадії конвеєра.
### `ConflictPolicy`
Тип політики конфліктів моста.
### `Predicate`
Функція-предикат `(item: T, index: number) => boolean`.
### `Selector`
Функція-селектор `(item: T, index: number) => R`.
### `Comparer`
Функція порівняння `(a: T, b: T) => number`.
### `IEqualityComparer`
Інтерфейс порівняння за значенням (`equals`, `hashCode`).
### `AnyTypedArray`
Об'єднання всіх 14 вбудованих `TypedArray` (включно з `Float16Array`, `BigInt64Array`, `BigUint64Array`).
### `IntegerTypedArray`
Об'єднання цілочисельних `TypedArray` включно з `Buffer`.
### `BigIntTypedArray`
Об'єднання `BigInt64Array | BigUint64Array`.
### `ShapeDescriptor`
Заморожений дескриптор форми з фіксованим набором полів для V8 Hidden Class.
### `ArrayShape`
Тип-тег форми `Array`.
### `ReadonlyArrayShape`
Тип-тег форми `ReadonlyArray`.
### `StringShape`
Тип-тег форми `String`.
### `SetShape`
Тип-тег форми `Set`.
### `ReadonlySetShape`
Тип-тег форми `ReadonlySet`.
### `MapShape`
Тип-тег форми `Map`.
### `ReadonlyMapShape`
Тип-тег форми `ReadonlyMap`.
### `TypedShape`
Тип-тег форми `TypedArray`.
### `BufferShape`
Тип-тег форми Node `Buffer`.
### `IteratorShape`
Тип-тег форми `Iterator`.
### `GroupShape`
Вкладена форма для `groupBy` (`Map<K, Lower<S, T>>`).
### `ChunkShape`
Вкладена форма для `chunk` (`Lower<S, T>[]`).
### `Domain`
Типовий оператор допустимого типу елементів форми.
### `Lower`
Типовий оператор зворотного перетворення форми в колекцію.
### `ShapeToken`
Об'єднання конструкторів і токенів для `.as()` / `.to()`.
### `ShapeOfToken`
Відображення токена в тип-тег форми.
### `ShapeOfSource`
Відображення типу вхідної колекції в тип-тег форми.
### `ToOptions`
Опції матеріалізації `.to()` (`shared`, `unit`, `strictFloat`).
### `AsEnumerableOptions`
Опції підняття `asEnumerable(opts)` (`unit`).
### `SortKeySpec`
Специфікація ключа сортування для `orderBy` / `thenBy`.
### `PipelineStage`
Дискриміноване об'єднання стадій конвеєра.
### `SourceReader`
Низькорівневий контракт читання джерела (pull + push + O(1) capabilities).
### `IEnumerable`
Базовий гібридний інтерфейс послідовності.
### `IGrouping`
Інтерфейс групи з ключем `key`.
### `ILookup`
Інтерфейс словника груп.
### `Seq`
Типозберігаюча послідовність `Seq<T, S>`.
### `IntegerTypedSeq`
Підтип `Seq` з hover-JSDoc попередженням про втрату точності.
### `IOrderedSeq`
Типозберігаюча відсортована послідовність із `thenBy` / `thenByDescending`.
### `BridgeInstallOptions`
Опції встановлення моста (`onConflict`, `propertyName`, `strict`).
### `BridgeConflict`
Опис одного конфлікту імені на прототипі.
### `BridgeInstallReport`
Звіт результату інсталяції моста.
### `KeyLookup`
Універсальний контракт словника для `distinct`, `join`, `groupBy`, `countBy`.
### `SortRequest`
Дискримінований запит на повне сортування або лінійну статистику (`first`/`last`/`at`).
### `PipelineDeps`
Інжектовані допоміжні порти для `pipeline-runner.ts` (збереження Flat-Star DAG).
### `PipelineExecution`
Результат компіляції конвеєра (`numericPolicy`, `tryGetCount`, `forEachWhile`, `iterate`).
### `LowerRequest`
Вхідний контракт для матеріалізації у цільову форму (`sequence-sinks.ts`).
### `FloatTypedShape`
Номінальний тег форми для `Float16Array`/`Float32Array`/`Float64Array` (без `TS2589`).
### `BigIntTypedShape`
Номінальний тег форми для `BigInt64Array`/`BigUint64Array` (без `TS2589`).
### `IntegerTypedShape`
Номінальний тег форми для цілочисельних `TypedArray`/`Buffer` (завжди `Domain = number`).
### `CoreSeq`
Внутрішній контракт `LinqSequence`, ізольований від зовнішніх module augmentations на `Seq<T, S>`.
### `CoreOrderedSeq`
Внутрішній впорядкований контракт `LinqSequence`.
