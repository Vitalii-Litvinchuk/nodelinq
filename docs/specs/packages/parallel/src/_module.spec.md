# Модуль `packages/parallel/src`

## [MEMORY & RUNTIME SPEC]
- **Allocations**: Ледачий пул `worker_threads` (`worker.unref()`, `idleTimeoutMs = 30_000`); zero-copy `SharedArrayBuffer` 2-pass (`count-then-write`) для `TypedArray`/`Buffer`, chunked `postMessage` для об'єктів.
- **Safety**: Явний `env`, pre-flight перевірка серіалізації, `AbortSignal` через атомарний `Int32Array`, тихий фолбек при `--disallow-code-generation-from-strings` (або `fallbackMode: 'throw'`).
