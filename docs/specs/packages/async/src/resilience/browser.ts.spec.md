# Специфікація `packages/async/src/resilience/browser.ts`

- **Role**: `CompositionRoot`

## Символи
### `createResiliencePipeline`
Реекспорт фабрики конвеєра відмовостійкості (браузерний режим без `node:*`).
### `retry`
Реекспорт стратегії повторних спроб.
### `circuitBreaker`
Реекспорт стратегії розмикача ланцюга.
### `timeout`
Реекспорт стратегії обмеження часу.
### `hedging`
Реекспорт стратегії хеджування.
### `fallback`
Реекспорт стратегії резервного значення.
### `rateLimiter`
Реекспорт стратегії обмеження швидкості.
### `getActiveResilienceContext`
Повертає `undefined` у браузерній збірці без `AsyncLocalStorage`.
### `BrokenCircuitError`
Реекспорт помилки відкритого розмикача.
### `IsolatedCircuitError`
Реекспорт помилки ізольованого розмикача.
### `TimeoutRejectedError`
Реекспорт помилки таймауту.
### `RateLimitRejectedError`
Реекспорт помилки перевищення ліміту запитів.
### `RESILIENCE_MESSAGES`
Реекспорт каталогу повідомлень.
### `CircuitBreakerManualControl`
Реекспорт типу ручного керування розмикачем.
### `CircuitBreakerState`
Реекспорт типу стану розмикача.
### `CircuitBreakerStrategyOptions`
Реекспорт опцій розмикача.
### `FallbackStrategyOptions`
Реекспорт опцій fallback.
### `HedgingStrategyOptions`
Реекспорт опцій hedging.
### `RateLimiterLike`
Реекспорт duck-type інтерфейсу лімітера.
### `RateLimiterStrategyOptions`
Реекспорт опцій стратегії rateLimiter.
### `RateLimitLeaseLike`
Реекспорт duck-type інтерфейсу лізу.
### `ResilienceContext`
Реекспорт типу контексту виконання.
### `ResilienceOperation`
Реекспорт типу операції.
### `ResilienceOutcomePredicate`
Реекспорт типу предиката помилки/результату.
### `ResiliencePipeline`
Реекспорт інтерфейсу конвеєра.
### `ResilienceStrategy`
Реекспорт типу стратегії.
### `RetryBackoffType`
Реекспорт типу алгоритму затримки.
### `RetryStrategyOptions`
Реекспорт опцій повторних спроб.
### `TimeoutStrategyOptions`
Реекспорт опцій таймауту.
