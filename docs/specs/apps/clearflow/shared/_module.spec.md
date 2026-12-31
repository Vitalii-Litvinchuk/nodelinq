# Модуль `apps/clearflow/shared`

[MEMORY & RUNTIME SPEC]
- **Середовище**: універсальний ESM (Node.js 22+ та браузер)
- **Пам'ять**: заморожені `Object.freeze` константи й типи без рантайм-залежностей

## Контракти та DI-топологія
- `config.ts` (`Config`): закриті enum-об'єкти, дефолтні ліміти, таблиці санкцій/FX/комісій.
- `contracts.ts` (`Contract`): спільні типи `RawOrderInput`, `NormalizedOrder`, `PartnerAuthResult`, `ClearedOrderRecord`, `TriageRow`, `DbOrderRow`, `BatchDecisionResponse`, `TelemetrySnapshot`.
