# Специфікація `packages/async/src/dataflow/contracts.ts`

- **Role**: `Contract`

## Символи
### `DataflowMessageHeader`
Монотонний токен повідомлення для 2PC-протоколу.
### `DataflowMessageStatus`
Статус прийняття повідомлення (`accepted` | `declined` | `postponing` | `postponed`).
### `DataflowConsumeResult`
Результат споживання відкладеного/зарезервованого повідомлення.
### `DataflowBlockOptions`
Базові опції блоку (`boundedCapacity`, `cancellationSignal`).
### `ExecutionDataflowBlockOptions`
Опції обчислювальних блоків (`maxDegreeOfParallelism`, `singleProducerConstrained`, `ensureOrdered`).
### `GroupingDataflowBlockOptions`
Опції групуючих блоків (`greedy`, `maxNumberOfGroups`).
### `DataflowLinkOptions`
Опції з'єднання блоків (`propagateCompletion`, `maxMessages`, `append`).
### `DataflowLink`
Хендл зв'язку `linkTo` з `dispose()` і `[Symbol.dispose]()`.
### `ITargetBlock`
Контракт приймача даних Dataflow.
### `ISourceBlock`
Контракт джерела даних Dataflow із 2PC (`consumeMessage`, `reserveMessage`, `releaseReservation`).
### `IPropagatorBlock`
Двонаправлений блок (`ITargetBlock & ISourceBlock`).
### `JoinBlock`
Інтерфейс 2-вхідного `JoinBlock` (`target1`, `target2`, вихідний `ISourceBlock`).
### `BatchedJoinBlock`
Інтерфейс пакетного `BatchedJoinBlock` (`target1`, `target2`, вихідний `ISourceBlock`).
### `BatchBlock`
Інтерфейс `BatchBlock` з методом `triggerBatch()`.
