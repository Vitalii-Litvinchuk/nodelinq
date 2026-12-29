# Специфікація `packages/async/src/resilience/errors.ts`

- **Role**: `Config`

## Символи
### `RESILIENCE_MESSAGES`
Каталог англомовних повідомлень для помилок відмовостійкості.
### `BrokenCircuitError`
Помилка відкритого розмикача ланцюга (`closed` → `open`).
### `IsolatedCircuitError`
Помилка вручну ізольованого розмикача ланцюга (`isolated`).
### `TimeoutRejectedError`
Помилка перевищення бюджету часу стратегії `timeout()`.
### `RateLimitRejectedError`
Помилка відмови у лізі стратегії `rateLimiter()` із полем `retryAfterMs`.
