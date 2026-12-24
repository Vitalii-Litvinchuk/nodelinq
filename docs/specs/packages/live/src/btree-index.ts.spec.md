# Специфікація `packages/live/src/btree-index.ts`

- **Role**: `CompositionRoot`

## Символи
### `IndexedEntry`
Запис індексу (`primaryKey`, `sortKey`).
### `BTreeNode`
Внутрішній або листовий вузол B-Tree із PACKED-масивами (`keys`, `children`, `subtreeSize`, `leaf`).
### `BTreeIndex`
B-Tree індекс із підтримкою тотального порядку (`null < undefined < values < NaN` + тай-брейк по `primaryKey`), `insert`, `delete`, `slice(offset, limit)` і `rankOf` за `O(log N)`.
### `compareSortValues`
Строгий тотальний компаратор (`null < undefined < values < NaN`).
### `comparePrimaryKeys`
Детермінований тай-брейк компаратор для первинних ключів.
### `compareEntries`
Повний компаратор записів індексу з урахуванням напрямку сортування.
### `createLeafNode`
Створює порожній листовий вузол.
### `lowerBound`
Бінарний пошук позиції вставки всередині вузла.
### `splitChild`
Розбиває переповнений вузол (`keys.length >= order`) навпіл.
### `insertNonFull`
Рекурсивно вставляє запис у непереповнений вузол.
### `deleteEntry`
Рекурсивно видаляє запис і оновлює `subtreeSize`.
### `collectSlice`
Збирає рівно `[start, start + count)` ключів за `O(log N + count)` без повного обходу.
