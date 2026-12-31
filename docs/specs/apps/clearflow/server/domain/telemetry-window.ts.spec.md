# Специфікація `apps/clearflow/server/domain/telemetry-window.ts`

- **Role**: `CompositionRoot`

### `LatencySummary`
Підсумок p50/p95/count по ковзному вікну.

### `TelemetryWindow`
O(1) кільцевий буфер на `RingBuffer` фіксованої ємності.

### `createTelemetryWindow`
Створює вікно метрик затримки без росту пам'яті.
