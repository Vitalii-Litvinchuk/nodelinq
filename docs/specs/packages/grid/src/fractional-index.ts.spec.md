# Специфікація `packages/grid/src/fractional-index.ts`

- **Role**: `CompositionRoot`

## Символи
### `generateKeyBetween`
Генерує base-62 ключ строго між `a` та `b` (із опційним 30-бітним джитером).
### `generateNKeysBetween`
Пакетно генерує `count` послідовних дробових ключів між `a` та `b`.
### `compareRankedRows`
Детермінований складений компаратор `[rank, id]` для `@nodelinq/live`.
### `needsRebalance`
Повідомляє, чи довжина дробового ключа перевищила безпечний поріг.
### `indexOfDigit`
Повертає індекс символу в base-62 алфавіті.
### `midpoint`
Обчислює лексикографічну середину між двома base-62 рядками.
### `appendRandomJitter`
Додає 30-бітний криптографічний суфікс при колаборативній вставці.
