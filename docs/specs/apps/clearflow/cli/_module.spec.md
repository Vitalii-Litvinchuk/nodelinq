# Модуль `apps/clearflow/cli`

[MEMORY & RUNTIME SPEC]
- **Середовище**: Node.js `>= 22.0.0` CLI-утиліта
- **Ізоляція мостів**: єдина точка входу в ClearFlow, де дозволено opt-in `@nodelinq/core/bridge` і `@nodelinq/async/bridge`

## Контракти та DI-топологія
- `settlement-report.ts` (`CompositionRoot`): підбиття підсумків зміни + бінарний експорт `Buffer`/`Float32Array`.
