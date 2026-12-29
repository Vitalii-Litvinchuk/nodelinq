# Специфікація `packages/core/src/collections/frozen/strategies.ts`

- **Role**: `Adapter`

## Символи
### `isAsciiNonArrayIndexFastKey`
Перевіряє, чи ключ придатний для V8 fast-properties (`ASCII`, не числовий індекс, не `__proto__`).
### `createEmptyStrategy`
Стратегія пошуку O(1) для порожнього словника/множини.
### `createSmallStrategy`
Лінійний пошук без алокацій для колекцій до 8 елементів.
### `tryCreateInt32DenseStrategy`
Щільний `Int32Array` індекс + `Uint32Array` бітмаска для щільних цілих ключів.
### `tryCreateFastStringStrategy`
Швидка стратегія з `{}` + `Object.setPrototypeOf(t, null)` (зберігає `%HasFastProperties()`).
### `createLengthMaskMapStrategy`
`Map` пошук із 32-бітною маскою довжини рядкових ключів.
### `buildLookupStrategy`
Обирає найоптимальнішу стратегію при заморожуванні.
### `createFrozenDictionary`
Будує `FrozenDictionary<K, V>` із 4-стратегійною V8-оптимізацією.
### `createFrozenSet`
Будує `FrozenSet<T>` із 4-стратегійною V8-оптимізацією.
