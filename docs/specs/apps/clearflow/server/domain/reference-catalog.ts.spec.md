# Специфікація `apps/clearflow/server/domain/reference-catalog.ts`

- **Role**: `CompositionRoot`

### `ReferenceCatalog`
Структура O(1) іммутабельних довідників (`FrozenSet` / `FrozenDictionary`).

### `createReferenceCatalog`
Створює заморожений каталог санкційних країн, валют, BIN високого ризику, тарифів мерчантів і FX-курсів.
