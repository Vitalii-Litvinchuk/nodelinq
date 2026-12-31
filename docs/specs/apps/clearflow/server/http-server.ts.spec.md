# Специфікація `apps/clearflow/server/http-server.ts`

- **Role**: `CompositionRoot`

### `ClearFlowServerOptions`
Опції порту, БД-шляху та режиму воркерів.

### `ClearFlowServer`
Інтерфейс керованого сервера (`baseUrl`, `partnerUrl`, `ingestRaw`, `close`).

### `startClearFlowServer`
Запускає `node:http` API (`/api/ingest`, `/api/stream`, `/api/decisions`, `/api/reorder`, `/api/analytics`, `/api/controls`, `/api/health`) та об'єднує всі підсистеми ClearFlow.

### `readRawBody`
Потоково зчитує тіло HTTP-запиту через `@nodelinq/async` `async$(req)`.

### `sendJson`
Повертає JSON-відповідь із CORS-заголовками.

### `tryServeStatic`
Віддає зібраний фронтенд із `web/dist` при запуску standalone-сервера.

### `ingestRaw`
Пропускає вхідний пакет замовлень через периметральний лімітер, текстовий сканер, нормалізатор і `ClearingMesh`.

### `parseIngestPayload`
Однопрохідно розбирає JSON-масив, один об'єкт або NDJSON для `POST /api/ingest`.
