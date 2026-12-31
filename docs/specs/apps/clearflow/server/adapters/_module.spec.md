# Модуль `apps/clearflow/server/adapters`

[MEMORY & RUNTIME SPEC]
- **Середовище**: Node.js `>= 22.0.0` (I/O порти, `try/catch` лише тут)
- **Ін'єкція часу**: усі таймери/лімітери/ретраї отримують `TimeProviderLike`

## Контракти та DI-топологія
Адаптери периметру (`rate-limiting`), партнера (`resilience`), сховища (`queryable` + `kysely` + `drizzle`), воркерів (`parallel` + `dataflow-workers`) і SSE.
