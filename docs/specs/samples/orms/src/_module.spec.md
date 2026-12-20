# Модуль `samples/orms/src`

## [MEMORY & RUNTIME SPEC]
- **Allocations**: Ізольований тестовий і бенчмарк-стенд (`node:sqlite` + PostgreSQL, Kysely + Drizzle + `@nodelinq/core` + `@nodelinq/async`). Попередня компіляція через `tsc` у `dist/*.js`.
- **Role**: `CompositionRoot` / `Contract` / `Config` — не входить у published npm-тарболи жодного пакета.
