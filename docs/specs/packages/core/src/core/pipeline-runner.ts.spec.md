# Специфікація `src/core/pipeline-runner.ts`

- **Role**: `Atom`

## Символи
### `runPipeline`
Компілює `PipelineStage[]` у злитий push-раннер та лінивий pull-ітератор.
### `StageRunContext`
Внутрішній контекст виконання (`deps`, `abort`).
### `resolveNumericPolicy`
Витягує останню явну політику `NumericPolicy` зі стадій.
### `compileStages`
Розбиває стадії на сегменти й збирає їх у єдиний push-конвеєр.
### `StageSegment`
Дискриміноване об'єднання `streaming` та `barrier` сегментів.
### `isBarrierStage`
Визначає стадії-бар'єри (`reverse`, `shuffle`, `order`, `groupBy`, `chunk`, `concat`, `rightJoin`).
### `splitAtBarrierStages`
Групує суміжні streaming-стадії між бар'єрами.
### `wrapStreamingStage`
Трансдюсер-обгортка однієї streaming-стадії.
### `indexInnerItems`
Індексує праву сторону join через `PipelineDeps.createLookup`.
### `wrapInnerJoin`
Лінива реалізація inner join.
### `wrapLeftJoin`
Лінива реалізація left join.
### `executeBarrierStage`
Виконання бар'єрних стадій (`concat`, `chunk`, `groupBy`, `rightJoin`, `reverse`, `shuffle`, `order`).
### `emitAll`
Емітує елементи буфера в `sink` із ранньою зупинкою.
### `createPullIterator`
Генератор pull-ітератора (лінивий без буфера для streaming-стадій).
### `createLazyStreamingIterator`
Покроковий генератор для ланцюгів без бар'єрів.
