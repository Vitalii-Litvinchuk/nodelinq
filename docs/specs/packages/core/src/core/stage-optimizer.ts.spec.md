# Специфікація `src/core/stage-optimizer.ts`

- **Role**: `Atom`

## Символи
### `optimizeStages`
Алгебраїчно спрощує масив `PipelineStage[]`: відкидає `skip(0)` і зливає сусідні стадії.
### `tryMergeStages`
Пробує об'єднати дві сусідні стадії (`skip+skip`, `take+take`, `numeric+numeric`, `order+order`).
