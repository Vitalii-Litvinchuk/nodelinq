# Специфікація `src/core/index.ts`

- **Role**: `CompositionRoot`

## Символи
### `$`
Функція підняття колекції у лінивий `Seq<T, ShapeOfSource<T>>` без зміни прототипів.
### `asEnumerable`
Канонічний синонім `$()` з опціями `AsEnumerableOptions`.
### `Linq`
Статичний фасад (`from`, `range`, `repeat`, `empty`).
### `ShapeKind`
Реекспорт словника форм.
### `TextUnit`
Реекспорт одиниць обходу рядків.
### `NumericPolicy`
Реекспорт політик цілочисельних перетворень.
### `SequenceConsumedError`
Реекспорт помилки повторного обходу ітератора.
### `ShapeViolationError`
Реекспорт помилки порушення домену форми.
### `NumericLossError`
Реекспорт помилки втрати точності.
### `BridgeVersionError`
Реекспорт помилки версій моста.
### `BridgeConflictError`
Реекспорт помилки конфлікту моста.
### `ElementOf`
Типовий помічник виведення типу елемента джерела для `$()`/`asEnumerable()`.
### `defineSequenceMethod`
Реекспорт реєстрації опціональних методів на `LinqSequence.prototype`.
### `deleteSequenceMethod`
Реекспорт видалення опціональних методів з `LinqSequence.prototype`.
