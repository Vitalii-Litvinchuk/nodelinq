# Модуль `apps/clearflow/web/src/grid`

[MEMORY & RUNTIME SPEC]
- **Середовище**: браузер ESM (`@nodelinq/grid` + `./fractional` + `./clipboard`)
- **Інваріанти**: проходить `@nodelinq/eslint-plugin` `configs.grid` без помилок

## Контракти та DI-топологія
`triage-engine.ts` (`CompositionRoot`): sealed Read/Write DI pipeline, `StagingOverlay`, `CWE-1236`.
