# Специфікація `packages/live/src/contracts.ts`

- **Role**: `Contract`

## Символи
### `DeltaKindValue`
Юніон видів дельт колекції (`insert` | `update` | `delete`).
### `OrderDirection`
Напрямок сортування (`asc` | `desc`).
### `CollectionDelta`
Атомарна дельта одного елемента за первинним ключем (`insert`, `update`, `delete`).
### `LiveParam`
Зовнішній типізований реактивний параметр із `get()`, `set()`, `subscribe()`.
### `LiveView`
Живе інкрементальне представлення з `snapshot()`, `subscribe()`, `changes()`, `asEnumerable()`, `dispose()`, `[Symbol.dispose]()`.
### `LiveGroupedView`
Живе представлення агрегації за ключем (`ReadonlyMap<G, V>`).
### `LiveQuerySpec`
Незмінна специфікація конвеєра live-запиту.
### `LiveQueryBuilder`
Типізований ланцюговий будівник live-вибірки (`withParam`, `where`, `orderBy`, `orderByDescending`, `skip`, `take`, `select`, `build`, `countBy`, `groupBy`, `aggregateBy`).
### `LiveCollection`
Явна типізована колекція з первинним ключем (`set`, `setMany`, `patch`, `delete`, `clear`, `batch`, `get`, `has`, `size`, `values`, `live`, `subscribe`).
### `ParamsRecord`
Карта параметрів `Record<string, unknown>`.
### `ParamMap`
Карта реактивних `LiveParam`.
### `DeltaListener`
Колбек-слухач пакета дельт колекції.
### `Unsubscribe`
Функція відписки `() => void`.
### `KeyComparator`
Компаратор ключів сортування `(a, b) => number`.
