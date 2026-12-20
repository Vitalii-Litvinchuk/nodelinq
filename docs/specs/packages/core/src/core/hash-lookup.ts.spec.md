# Специфікація `src/core/hash-lookup.ts`

- **Role**: `Atom`

## Символи
### `createHashLookup`
Створює `KeyLookup` на базі нативного `Map` або кастомного `IEqualityComparer`.
### `BucketEntry`
Внутрішній запис бакета хеш-таблиці `{ key, value }`.
### `createCustomLookup`
Реалізація bucketed хеш-таблиці з `hashCode()` та `equals()`.
