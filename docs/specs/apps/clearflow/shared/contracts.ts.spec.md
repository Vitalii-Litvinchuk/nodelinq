# Специфікація `apps/clearflow/shared/contracts.ts`

- **Role**: `Contract`

### `RawOrderInput`
Вхідна подія транзакції/замовлення на периметрі.

### `OrderLineItem`
Позиція товару в замовленні.

### `NormalizedOrder`
Нормалізоване замовлення після `@nodelinq/core` та сканерів безпеки.

### `PartnerAuthResult`
Результат авторизації, FX та BIN-перевірки від Partner Gateway.

### `ClearedOrderRecord`
Фінальний скорений запис клірингу для БД та `LiveCollection`.

### `TriageRow`
Плоский рядок представлення для `@nodelinq/grid` у браузері.

### `DbOrderRow`
Схема рядка SQLite / PostgreSQL для `@nodelinq/queryable`.

### `DecisionPatchRequest`
Запит мутації від оператора з оптимістичним `expectedVersion`.

### `DecisionPatchResult`
Результат окремого рядка для HTTP `200` / `207 Multi-Status`.

### `BatchDecisionResponse`
Зведена відповідь пакетного коміту рішень.

### `TelemetrySnapshot`
Знімок живих метрик `RingBuffer`, `CircuitBreaker`, `LiveGroupedView`.

### `SseEnvelope`
Конверт серверної події SSE.

### `AnalyticsCountryRow`
Агрегований SQL-рядок аналітики по країнах.

### `ControlPatchRequest`
Команда керування `LiveParam`, режимом збоїв або генератором трафіку.

### `IngestResponse`
Результат прийому потоку на `/api/ingest`.
