# Специфікація `packages/core/src/time/dispose-symbols.ts`

- **Role**: `Config`

## Символи
### `symRef`
Структурне посилання на `Symbol` для безпечного вилучення `dispose`/`asyncDispose` без звуження типу до `never`.
### `DISPOSE_SYMBOL`
Pure-константа для `Symbol.dispose` із фолбеком на `Symbol.for('Symbol.dispose')`.
### `ASYNC_DISPOSE_SYMBOL`
Pure-константа для `Symbol.asyncDispose` із фолбеком на `Symbol.for('Symbol.asyncDispose')`.
