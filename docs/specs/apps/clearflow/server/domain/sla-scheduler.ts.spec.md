# Специфікація `apps/clearflow/server/domain/sla-scheduler.ts`

- **Role**: `CompositionRoot`

### `SlaTicket`
Запис замовлення в черзі дедлайнів SLA.

### `SlaScheduler`
Обгортка над 4-арною `PriorityQueue` із числовим `Float64Array` SoA.

### `createSlaScheduler`
Створює планувальник найближчих дедлайнів SLA.
