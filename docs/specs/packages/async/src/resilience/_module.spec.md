# Модульна специфікація `packages/async/src/resilience/` (`_module.spec.md`)

- **Origin**: `PreExisting`
- **InheritanceMode**: `StrictCanonical`
- **BoundedContext**: Відмовостійкі конвеєри (`@nodelinq/async/resilience`) через функціональну композицію без God-класу

## [MEMORY & RUNTIME SPEC]
- Функціональна композиція (`createResiliencePipeline(...strategies)`) без імпорту `rate-limiting/` (`RateLimiterLike` duck-typing).
- `browser.ts` не імпортує `node:async_hooks`; `node.ts` додає опційну пропагацію `ResilienceContext` через `AsyncLocalStorage`.
- `Timeout` створює локальний `AbortController` + `TimeProvider.createTimer()` без `AbortSignal.timeout()` із миттєвим `dispose()` у `finally`.
- `CircuitBreaker` зберігає вікно у фіксованому `Uint32Array` на монотонному `TimeProvider.getTimestamp()`.
