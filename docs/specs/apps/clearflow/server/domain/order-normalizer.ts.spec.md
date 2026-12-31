# Специфікація `apps/clearflow/server/domain/order-normalizer.ts`

- **Role**: `CompositionRoot`

### `normalizeOrder`
Нормалізує вхідне замовлення через `@nodelinq/core` (`TextUnit.Grapheme`, `NumericPolicy`, `{ strictFloat: 'warn' }`).

### `buildBatchDigestBuffer`
Пакує суми/комісії батча у `Int32Array`, `Float32Array` і `Buffer` через shape-preserving `@nodelinq/core`.
