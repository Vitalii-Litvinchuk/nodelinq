# Модуль `apps/clearflow/tests`

[MEMORY & RUNTIME SPEC]
- **Середовище**: Node.js `>= 22.0.0` `node --test`
- **Покриття**: детермінований прогін на `FakeTimeProvider`, SQLite Kysely/Drizzle + HTTP 207, Wasm SIMD + SAB workers, opt-in CLI `./bridge`

## Контракти та DI-топологія
Інтеграційні та unit-тести ClearFlow.
