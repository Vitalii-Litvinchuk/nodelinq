# Специфікація `samples/studio/src/data/fakeapi.ts`

- **Role**: `Adapter`

## Символи
### `DataOrigin`
Джерело даних (`live` | `cache` | `fallback`).
### `ProductRecord`
Товар із `fakeapi.dev/api/v1/products`.
### `UserRecord`
Користувач із `fakeapi.dev/api/v1/users`.
### `OrderRecord`
Нормалізоване замовлення, з’єднане з реальними `products` і `users` із `fakeapi.dev` (або локального fallback при `429`/офлайні).
### `OpsDataset`
Єдиний знімок даних застосунку (`products`, `users`, `orders`, `origin`, `syncedAt`, `note`).
### `CacheEnvelope`
Структура кешу в `localStorage` для економії квоти `100 req/h`.
### `readCache`
Читає кешовані дані з `localStorage` у межах TTL.
### `writeCache`
Зберігає отриманий знімок `fakeapi.dev` у `localStorage`.
### `clearOpsCache`
Очищує локальний кеш `fakeapi.dev` із `localStorage`.
### `fetchPagedList`
Завантажує до `targetCount` записів із `fakeapi.dev` (по `100` на сторінку, до `2` сторінок для економії квоти).
### `extractList`
Безпечно витягує масив `data` з відповіді `fakeapi.dev`.
### `fetchJson`
Виконує `fetch` із `AbortSignal` і повертає HTTP-статус разом із тілом.
### `normalizeProduct`
Нормалізує запис товару `fakeapi.dev` до `ProductRecord`.
### `normalizeUser`
Нормалізує запис користувача `fakeapi.dev` до `UserRecord`.
### `hydrateOrders`
Збагачує `orders` реальними іменами клієнтів, країнами й товарами з `fakeapi.dev`.
### `buildFallbackDataset`
Формує чесний офлайн-fallback лише при недоступності мережі або `429`.
### `loadOpsDataset`
Завантажує реальні `products`, `orders`, `users` із `fakeapi.dev` за 3 запити (з 15-хвилинним кешем і кнопкою force refresh).
### `fetchOrdersPage`
Завантажує одну реальну сторінку замовлень із `fakeapi.dev` для стрімінгу через `@nodelinq/async`.
### `formatUsd`
Форматує суму в USD.

### `FetchMode`
Режим завантаження датасету (`cached` | `refresh`).

### `PaginationState`
Ознака наявності наступної сторінки пагінації (`more` | `end`).
