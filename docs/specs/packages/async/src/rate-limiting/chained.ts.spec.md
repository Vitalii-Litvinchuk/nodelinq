# Специфікація `packages/async/src/rate-limiting/chained.ts`

- **Role**: `Atom`

## Символи
### `disposeAllReverse`
Атомарно звільняє захоплені лізи у зворотному порядку.
### `createChainedRateLimiter`
Композиція кількох лімітерів з атомарним відкатом попередніх лізів при відмові.
