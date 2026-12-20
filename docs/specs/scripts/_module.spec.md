# Модуль `scripts`

## [MEMORY & RUNTIME SPEC]
- **Allocations**: CLI-скрипт збірки workspace-пакетів (послідовний запуск `tsc` у топологічному порядку + копіювання ambient `.d.ts` та `LICENSE`).
- **Role**: `CompositionRoot` — build tooling монорепозиторію.
