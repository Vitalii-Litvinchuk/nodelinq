# Специфікація `packages/core/src/search/values/aho-corasick.ts`

- **Role**: `Adapter`

## Символи
### `escapeRegExpLiteral`
Екранує спецсимволи регулярних виразів для безпечної ReDoS-стійкої альтернації.
### `buildFlatAhoCorasick`
Будує плоский `Int32Array` CSR-автомат Ахо–Корасік без об’єктних вузлів.
### `createStringSearchValuesImpl`
Гібридна реалізація пошуку багатьох підрядків (RegExp <= 16 або плоский `Int32Array` Ахо–Корасік > 16).
