# Модуль `samples/studio/node-demos`

Автономний Node.js 24+ CLI-скрипт для реального запуску `@nodelinq/parallel` (`worker_threads` + `SharedArrayBuffer`) та `@nodelinq/eslint-plugin` (ESLint v10 `Linter`).

## [MEMORY & RUNTIME SPEC]
- Runtime: Node.js 24+ native type stripping
- Cleanup: обов’язковий `disposeWorkerPool()` у `finally`
- File roles: `CompositionRoot` (`parallel-and-eslint.ts`)
