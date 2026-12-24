# Специфікація `packages/queryable/src/contracts.ts`

- **Role**: `Contract`

## Символи
### `SqlDialectKind`
Закритий тип діалекту SQL (`sqlite` | `postgres`).
### `BooleanStorageMode`
Режим кодування `boolean` у параметрах (`integer` | `native`).
### `ExprOperator`
Юніон підтримуваних операторів порівняння та шаблонів (`eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `in`, `notIn`, `between`, `like`, `ilike`, `isNull`, `isNotNull`).
### `AggregateKind`
Юніон підтримуваних SQL-агрегатів (`count`, `sum`, `min`, `max`, `avg`).
### `OrderDirection`
Напрямок сортування (`asc` | `desc`).
### `PredicateExpr`
AST-вузол логічного предиката (порівняння, `and`, `or`, `not`, `const`).
### `OrderBySpec`
Специфікація одного поля сортування (`column`, `direction`).
### `ProjectionSpec`
Специфікація проєкції (`alias`, `kind`: column або aggregate, `column`, `aggregate`).
### `QueryPlanIR`
Імутабельне проміжне представлення SQL-запиту (`table`, `where`, `select`, `distinct`, `groupBy`, `orderBy`, `limit`, `offset`).
### `CompiledSql`
Скомпільований SQL-запит (`sql`, `params`, `dialect`).
### `CompileOptions`
Опції компіляції SQL (`booleanMode`).
### `BoolExpr`
Публічний ланцюговий інтерфейс логічного виразу (`.and()`, `.or()`, `.not()`).
### `ColumnExpr`
Публічний інтерфейс типізованої колонки для побудови предикатів.
### `ColumnProxy`
Відображення полів моделі `T` у `ColumnExpr`.
### `AggregateBuilder`
Будівник SQL-агрегатів (`count`, `sum`, `min`, `max`, `avg`).
### `AggregateOutput`
Вихідний тип об’єкта агрегації.
### `Queryable`
Незмінний типобезпечний фасад запиту (`where`, `select`, `distinct`, `orderBy`, `orderByDescending`, `thenBy`, `thenByDescending`, `skip`, `take`, `groupBy`, `aggregate`, `toSql`, `toIR`).
### `OrderedQueryable`
Інтерфейс відсортованого `Queryable` із `thenBy`/`thenByDescending`.
### `GroupedQueryable`
Інтерфейс згрупованого `Queryable` із `aggregate()`.
### `RawQueryResultRow`
Допоміжний тип запису рядка результату.
