# Специфікація `apps/clearflow/web/src/api/clearflow-client.ts`

- **Role**: `Adapter`

### `connectClearFlowStream`
Підключається до SSE `/api/stream` із безпечним розбором `snapshot`/`telemetry`.

### `commitDecisionsApi`
Відправляє batch на `POST /api/decisions`, коректно обробляючи HTTP `200` і `207 Multi-Status`.

### `fetchOrdersApi`
Отримує повний список збережених замовлень усіх статусів із `GET /api/orders`.

### `ingestOrdersApi`
Надсилає одне або кілька нових замовлень у конвеєр `POST /api/ingest`.

### `fetchAnalyticsApi`
Запитує зведену аналітику країн із підтримкою скасування через `AbortSignal` (`GET /api/analytics`).

### `AnalyticsPayload`
Відповідь `GET /api/analytics` з агрегатами країн і SQL-прев'ю.
