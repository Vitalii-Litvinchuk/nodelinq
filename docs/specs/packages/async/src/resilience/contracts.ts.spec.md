# Специфікація `packages/async/src/resilience/contracts.ts`

- **Role**: `Contract`

## Символи
### `ResilienceContext`
Контекст виконання операції (`operationKey`, `attemptNumber`, `signal`, `metadata`).
### `ResilienceOperation`
Асинхронний колбек операції `(ctx: ResilienceContext) => Promise<T>`.
### `ResilienceStrategy`
Функціональна обгортка-стратегія поверх наступної ланки конвеєра.
### `ResiliencePipeline`
Виконуваний конвеєр відмовостійкості (`execute`, `compose`).
### `ResilienceOutcomePredicate`
Предикат перевірки потреби обробки помилки або результату.
### `RateLimitLeaseLike`
Структурний duck-type лізу для `rateLimiter()` без імпорту `rate-limiting`.
### `RateLimiterLike`
Структурний duck-type лімітера для `rateLimiter()`.
### `RetryBackoffType`
Алгоритм розрахунку затримки (`constant` | `linear` | `exponential` | `decorrelatedJitterV2`).
### `RetryStrategyOptions`
Опції стратегії `retry()`.
### `CircuitBreakerState`
Стан розмикача (`closed` | `open` | `halfOpen` | `isolated`).
### `CircuitBreakerManualControl`
Ручне керування ізоляцією/скиданням розмикача (`isolate`, `close`).
### `CircuitBreakerStrategyOptions`
Опції стратегії `circuitBreaker()`.
### `TimeoutStrategyOptions`
Опції стратегії `timeout()`.
### `HedgingStrategyOptions`
Опції стратегії `hedging()`.
### `FallbackStrategyOptions`
Опції стратегії `fallback()`.
### `RateLimiterStrategyOptions`
Опції стратегії `rateLimiter()`.
