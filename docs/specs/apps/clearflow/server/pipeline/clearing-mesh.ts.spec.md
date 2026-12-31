# Специфікація `apps/clearflow/server/pipeline/clearing-mesh.ts`

- **Role**: `CompositionRoot`

### `ClearingMeshOptions`
Інжектовані залежності (`TimeProviderLike`, адаптери, колбеки БД/триажу/телеметрії).

### `ClearingMesh`
Управління життєвим циклом конвеєра (`ingestOrder`, `submitSettlement`, `flushNow`, `drain`, `dispose`).

### `createClearingMesh`
З'єднує `BoundedChannel`, `UnboundedPrioritizedChannel`, `UnboundedChannel`, усі блоки `@nodelinq/async/dataflow` (`Buffer`, `Transform`, `TransformMany`, `JoinBlock`, `BatchedJoinBlock`, `Broadcast`, `WriteOnce`, `Batch`, `Action`, `nullTarget`), `PeriodicTimer` і `WorkerTransformBlock`.
