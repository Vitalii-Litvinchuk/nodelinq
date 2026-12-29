# Специфікація `packages/parallel/src/dataflow-workers/worker-blocks.ts`

- **Role**: `Adapter`

## Символи
### `nextHeader`
Генерує унікальний позитивний 2PC токен повідомлення.
### `createWorkerTransformBlock`
Фабрика `TransformBlock` на базі пулу статичних ESM `worker_threads` із підтримкою `ensureOrdered` і `transferables`.
### `createWorkerActionBlock`
Фабрика термінального `ActionBlock` на базі пулу статичних ESM `worker_threads`.
