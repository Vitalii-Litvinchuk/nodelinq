# Специфікація `samples/studio/node-demos/parallel-and-eslint.ts`

- **Role**: `CompositionRoot`

## Символи
### `runParallelDemo`
Виконує реальний `@nodelinq/parallel` на `Float64Array(100_000)` через `worker_threads` + `SharedArrayBuffer` і прибирає пул через `disposeWorkerPool()`.
### `runEslintDemo`
Запускає ESLint v10 `Linter` із `@nodelinq/eslint-plugin` та виводить реальні повідомлення й suggestions для обох правил.
### `main`
Послідовно викликає обидва Node 24 демо.
