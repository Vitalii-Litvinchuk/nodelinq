# Специфікація `samples/studio/src/tabs/ParallelTab.tsx`

- **Role**: `CompositionRoot`

## Символи
### `ParallelTabProps`
Вхідні властивості вкладки (`products`).
### `ParallelTab`
Демонстрація патерну `@nodelinq/parallel`: off-main-thread Web Worker поверх масштабованих цін із `fakeapi.dev` + Node.js 24 `worker_threads` приклад.
### `makePriceArray`
Створює `Float64Array<ArrayBuffer>` фіксованого розміру на основі цін товарів із `fakeapi.dev`.
