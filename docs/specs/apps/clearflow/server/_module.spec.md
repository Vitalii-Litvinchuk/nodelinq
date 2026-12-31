# Модуль `apps/clearflow/server`

[MEMORY & RUNTIME SPEC]
- **Середовище**: Node.js `>= 22.0.0` (`node:http`, `node:sqlite`, `worker_threads`)
- **Життєвий цикл**: детермінований graceful shutdown (`AbortController` + `dispose()` + `disposeWorkerPool()`)

## Контракти та DI-топологія
- `http-server.ts` (`CompositionRoot`): REST + SSE ендпоїнти.
- `main.ts` (`CompositionRoot`): запуск, гідрація з БД та закриття ресурсів.
