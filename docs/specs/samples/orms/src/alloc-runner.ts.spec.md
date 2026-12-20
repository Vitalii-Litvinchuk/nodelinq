# Специфікація `samples/orms/src/alloc-runner.ts`

- **Role**: `CompositionRoot`

## Символи
### `main`
Прохід B (`--expose-gc` + `HeapProfiler.startSampling`): вимірює `allocatedBytesPerOp`, Minor/Major GC, retained/external heap delta та топ call-frames, зберігає `reports/latest-pass-b.json`.
