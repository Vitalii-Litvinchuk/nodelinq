# Специфікація `packages/async/src/resilience/retry.ts`

- **Role**: `Atom`

## Символи
### `isAbortError`
Визначає помилки скасування `AbortError` для негайного припинення повторів.
### `retry`
Створює стратегію повторних спроб із `DecorrelatedJitterBackoffV2` та `TimeProvider`.
