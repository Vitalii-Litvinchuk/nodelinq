# Специфікація `packages/async/src/rate-limiting/contracts.ts`

- **Role**: `Contract`

## Символи
### `RateLimitQueueProcessingOrder`
Порядок обслуговування черги очікувачів (`oldestFirst` | `newestFirst`).
### `RateLimitLease`
Ліз із `isAcquired`, `retryAfterMs`, `dispose()` та `[Symbol.dispose]()`.
### `RateLimiterStatistics`
Статистика доступних пермітів, черги та лічильників лізів.
### `RateLimiter`
Уніфікований інтерфейс лімітера (`attemptAcquire`, `acquireAsync`, `getStatistics`, `dispose`).
### `ReplenishingRateLimiter`
Лімітер із підтримкою ручного поповнення (`tryReplenish`).
### `ConcurrencyLimiterOptions`
Опції лімітера паралелізму.
### `FixedWindowRateLimiterOptions`
Опції фіксованого вікна.
### `SlidingWindowRateLimiterOptions`
Опції ковзного вікна на `Uint32Array`.
### `TokenBucketRateLimiterOptions`
Опції відра токенів.
### `PartitionedRateLimiterOptions`
Опції партиціонованого лімітера з LRU-обмеженням.
