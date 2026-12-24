# Специфікація `samples/studio/src/data/seed.ts`

- **Role**: `CompositionRoot`

## Символи
### `OrderStatus`
Статус замовлення (`paid` | `pending` | `refunded` | `cancelled`).
### `OrderRecord`
Модель замовлення для всіх вкладок вітрини.
### `DEFAULT_ROW_COUNT`
Розмір датасету за замовчуванням (`5_000`).
### `mulberry32`
Детермінований PRNG для відтворюваного сідінгу.
### `generateOrders`
Генерує масив `OrderRecord[]` без мережевих запитів.
### `formatUsd`
Форматує суму в центах у рядок USD.
