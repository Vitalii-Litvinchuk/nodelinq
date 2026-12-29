# Модульна специфікація `packages/async/src/rate-limiting/` (`_module.spec.md`)

- **Origin**: `PreExisting`
- **InheritanceMode**: `StrictCanonical`
- **BoundedContext**: Алгоритми обмеження швидкості (`@nodelinq/async/rate-limiting`) без залежності на Node-стріми чи `resilience/`

## [MEMORY & RUNTIME SPEC]
- Синхронний `attemptAcquire()` уникає алокації `Promise`, використовуючи статичні `/* @__PURE__ */` синглтони лізів там, де не потрібен стан звільнення.
- `SlidingWindow` спирається на фіксований `Uint32Array(segmentsPerWindow)`.
- Черга очікувачів (`'oldestFirst'` через `RingBuffer` або `'newestFirst'` стеком) використовує `subscribeAbort()` для захисту від `MaxListenersExceededWarning`.
- `Partitioned` має обмежений LRU кеш партицій, а `Chained` атомарно звільняє частково захоплені лізи при відмові.
