# Специфікація `src/core/errors.ts`

- **Role**: `Config`

## Символи
### `SequenceConsumedError`
Помилка повторного обходу одноразового `Iterator`.
### `ShapeViolationError`
Помилка порушення `Domain<S>` під час матеріалізації в форму.
### `NumericLossError`
Помилка втрати точності при `.numeric('throw')`.
### `BridgeVersionError`
Помилка конфлікту версій двох копій пакета при інсталяції моста.
### `BridgeConflictError`
Помилка конфлікту імен на прототипі в строгому режимі.
