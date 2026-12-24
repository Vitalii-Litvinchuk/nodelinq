# Специфікація `packages/live/src/live-collection.ts`

- **Role**: `CompositionRoot`

## Символи
### `LiveParamImpl`
Реалізація `LiveParam<V>` із `Object.is`-перевіркою змін.
### `LiveCollectionImpl`
Реалізація `LiveCollection<T, K>` із `batch()`-коалесценцією дельт та сповіщенням підписників.
### `LiveQueryBuilderImpl`
Незмінний будівник live-запитів із `countBy`, `groupBy`, `aggregateBy` та `build`.
### `createGroupedLiveView`
Створює інкрементальне груповане представлення (`countBy`, `groupBy`, `aggregateBy`) із `Symbol.dispose`.
### `createLiveCollection`
Публічна фабрика `createLiveCollection<T, K>(getKey)`.
### `createLiveParam`
Публічна фабрика `createLiveParam<V>(initial)`.
