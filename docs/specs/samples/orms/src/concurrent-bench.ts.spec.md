# Специфікація `samples/orms/src/concurrent-bench.ts`

- **Role**: `CompositionRoot`

## Символи
### `percentile`
Обчислює перцентиль (`p50`/`p95`/`p99`) з відсортованого масиву затримок.
### `runLoadScenario`
Запускає навантаження (`totalRequests` із заданою `concurrency`) на локальний `node:http` сервер поверх PostgreSQL 17, вимірюючи req/s, латентність, піковий RSS та паузи GC.
### `main`
Піднімає PostgreSQL-пул (`max: 10`), локальний `node:http` сервер, проганяє eager vs cursor+`@nodelinq/async` сценарії та зберігає `reports/pg-concurrent-<scale>.json`.
