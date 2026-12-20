# Специфікація `src/core/sequence-sinks.ts`

- **Role**: `Atom`

## Символи
### `lowerToShape`
Матеріалізує послідовність у цільову форму з перевіркою `Domain` та політиками `NumericPolicy`.
### `lowerToArray`
Збирає PACKED-масив через `[]` + `push`.
### `lowerToString`
Конкатенує рядкові елементи із перевіркою `ShapeViolationError`.
### `lowerToSet`
Збирає `Set`.
### `lowerToMap`
Збирає `Map` із перевіркою 2-кортежів.
### `lowerToBuffer`
Збирає Node `Buffer` (із підтримкою `shared`).
### `lowerToTypedArray`
Збирає будь-який із 14 типів `TypedArray`.
### `instantiateTyped`
Створює `TypedArray` на `ArrayBuffer` або `SharedArrayBuffer`.
### `collectCheckedBigInts`
Валідує `bigint` для `BigInt64Array`/`BigUint64Array`.
### `collectCheckedNumbers`
Валідує `number`, застосовує `NumericPolicy` та dev-попередження `NODELINQ_LOSSY_INTEGER`.
### `applyNumericPolicy`
Реалізація 7 політик (`native`, `truncate`, `round`, `floor`, `ceil`, `clamp`, `throw`).
### `isDevWarningEnabled`
Перевіряє `NODE_ENV !== 'production'` або `NODELINQ_DEBUG=1`.
### `isExplicitDebugEnabled`
Перевіряє явне увімкнення `NODELINQ_DEBUG=1`.
### `detectFloatLossReason`
Недеструктивно визначає overflow/underflow при нативному записі JS `number` у `Float32Array` або `Float16Array`.
### `maybeEmitLossyFloatWarning`
Одноразово емітує `process.emitWarning` із кодом `NODELINQ_LOSSY_FLOAT` на пару `float:ctorName:site` без зміни даних.
### `detectLossReason`
Повертає причину втрати точності (non-finite, fractional, overflow).
### `maybeEmitLossyWarning`
Одноразово емітує `process.emitWarning` на пару `ctorName:site`.
### `captureCallSite`
Знаходить перший рядок стеку поза внутрішніми модулями `@nodelinq/core`.
### `createLazyIteratorObject`
Повертає лінивий `IteratorObject` без споживання джерела.
### `describeValue`
Людський опис типу значення для діагностики `ShapeViolationError`.
