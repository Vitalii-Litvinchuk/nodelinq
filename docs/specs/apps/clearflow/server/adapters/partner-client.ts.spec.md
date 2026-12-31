# Специфікація `apps/clearflow/server/adapters/partner-client.ts`

- **Role**: `Adapter`

### `PartnerClientOptions`
Параметри URL, лімітера, `TimeProviderLike` та конфігу `resilience`.

### `PartnerClient`
HTTP-клієнт до Partner Gateway з усіма 6 стратегіями `@nodelinq/async/resilience` та `CircuitBreakerManualControl`.

### `createPartnerClient`
Збирає `fallback -> hedging -> retry(decorrelatedJitterV2) -> circuitBreaker -> rateLimiter -> timeout`.

### `defaultFetch`
Стандартна обгортка над глобальним `fetch` із прокиданням `AbortSignal`.
