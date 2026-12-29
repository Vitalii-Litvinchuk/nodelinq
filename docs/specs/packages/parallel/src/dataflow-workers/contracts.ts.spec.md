# Специфікація `packages/parallel/src/dataflow-workers/contracts.ts`

- **Role**: `Contract`

## Символи
### `WorkerDataflowConsumeResult`
Структурний результат споживання 2PC повідомлення.
### `WorkerDataflowLink`
Хендл зв’язку `linkTo` для worker-блоків.
### `WorkerDataflowLinkOptions`
Опції підключення виходу worker-блоку.
### `WorkerDataflowSource`
Структурний `ISourceBlock` для зв’язування з `@nodelinq/async/dataflow`.
### `WorkerDataflowTarget`
Структурний `ITargetBlock`.
### `WorkerPropagatorBlock`
Двонаправлений worker-блок (`ITargetBlock & ISourceBlock`).
### `WorkerModuleProcessor`
Посилання на статичний ESM-обробник (`moduleUrl`, `exportName`).
### `WorkerTransformBlockOptions`
Опції створення `WorkerTransformBlock`.
### `WorkerTransferable`
Тип переносимих буферів і портів без прив'язки до DOM.
### `WorkerActionBlockOptions`
Опції створення `WorkerActionBlock`.
