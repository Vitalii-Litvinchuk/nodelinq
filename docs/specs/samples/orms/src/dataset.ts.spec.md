# Специфікація `samples/orms/src/dataset.ts`

- **Role**: `CompositionRoot`

## Символи
### `generateOrderEvent`
Детерміновано генерує один 20-колонковий рядок `order_events` за індексом `id` (`@faker-js/faker` + `@snaplet/copycat`, інваріантність до `N`).
### `generateOrderEvents`
Генерує потік або масив із `count` рядків.
### `computeDatasetDigest`
Обчислює SHA-256 контрольну суму перших `count` рядків для перевірки префіксної ідентичності.
### `mulberry32`
Легкий беззалежний PRNG для стабільного розподілу числових полів.
### `pick`
Детермінований вибір елемента зі словника.
