# Модуль `apps/clearflow/web/src/api`

[MEMORY & RUNTIME SPEC]
- **Середовище**: браузер ESM (`fetch`, `EventSource`)
- **Відмовостійкість**: обробка HTTP `200`/`207`, reconnect SSE

## Контракти та DI-топологія
`clearflow-client.ts` (`Adapter`): REST + SSE транспорт до `server/http-server.ts`.
