# Модуль `apps/clearflow`

[MEMORY & RUNTIME SPEC]
- **Середовище**: Node.js `>= 22.0.0` (`erasableSyntaxOnly: true`) + Vite 8 / Solid.js 2.0
- **Бюджет**: чистий ESM, 0 мутацій глобальних прототипів (крім opt-in `cli/settlement-report.ts`)

## Контракти та DI-топологія
Коренева конфігурація повного застосунку **ClearFlow** (`eslint.config.mjs` підключає `@nodelinq/eslint-plugin` із `strict-type-checked`, `tree-shaking`, `grid`).
