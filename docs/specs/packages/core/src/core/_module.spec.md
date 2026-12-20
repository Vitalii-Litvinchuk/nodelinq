# Модуль `src/core`

## [MEMORY & RUNTIME SPEC]
- **Allocations**: Плоский `PipelineStage[]`, злитий push-цикл `forEachWhile` без `{ value, done }`, PACKED `[]`+`push` для `Array`, `new Ctor(n)` або resizable `ArrayBuffer` для `TypedArray`/`Buffer`, одноразові dev-попередження `NODELINQ_LOSSY_INTEGER` (0 перевірок у production).
- **Complexity**: O(1) lift / `skip` / `take` на індексних джерелах; O(N) single-pass fusion; O(N) QuickSelect для `elementAt` і Θ(n) для `min`/`max` на відсортованій послідовності.
- **Concurrency**: Синхронний, без стану, безпечний для повторного використання (крім одноразового `Iterator`).
