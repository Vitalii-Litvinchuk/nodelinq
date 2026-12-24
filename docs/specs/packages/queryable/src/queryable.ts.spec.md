# Специфікація `packages/queryable/src/queryable.ts`

- **Role**: `CompositionRoot`

## Символи
### `QueryableImpl`
Незмінна реалізація `Queryable`, `OrderedQueryable` та `GroupedQueryable` поверх `QueryPlanIR`.
### `queryable`
Публічна фабрика `queryable<T>(tableName)` для створення типізованого SQL pushdown запиту.
### `combineWhere`
Об’єднує наявний `WHERE` із новим предикатом через логічне `AND`.
### `validateProjectionAlias`
Валідує ключ проєкції або агрегації як безпечний SQL-ідентифікатор.
### `validateOrderInput`
Витягує та валідує ім’я колонки для `orderBy` / `thenBy`.
