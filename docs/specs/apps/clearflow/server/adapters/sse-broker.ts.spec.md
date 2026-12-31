# Специфікація `apps/clearflow/server/adapters/sse-broker.ts`

- **Role**: `Adapter`

### `SseBroker`
Транслює `SseEnvelope` (знімки `LiveView` і тіки телеметрії `PeriodicTimer`) усім підключеним HTTP SSE клієнтам.

### `createSseBroker`
Створює менеджер підключень SSE із коректною відпискою на `close` / `AbortSignal`.
