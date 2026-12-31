# Специфікація `apps/clearflow/server/adapters/perimeter-limiter.ts`

- **Role**: `Adapter`

### `PerimeterAcquireResult`
Результат допуску на периметрі (`ok`, `reason`, `retryAfterMs`, `lease`).

### `PerimeterLimiter`
Інтерфейс багаторівневого лімітера (усі 6 типів `@nodelinq/async/rate-limiting`).

### `createPerimeterLimiter`
Збирає `TokenBucket`, `Partitioned(SlidingWindow)`, `Concurrency`, `FixedWindow` і `ChainedRateLimiter`.

### `PerimeterLimiterOptions`
Опції лімітів та ін'єктованого `TimeProviderLike` для периметра.

### `getChain`
Ліниво збирає `ChainedRateLimiter` для конкретного мерчанта.
