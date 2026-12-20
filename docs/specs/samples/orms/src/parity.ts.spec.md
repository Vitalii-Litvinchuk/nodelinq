# Специфікація `samples/orms/src/parity.ts`

- **Role**: `CompositionRoot`

## Символи
### `main`
Функціональний пре-гейт: перевіряє префіксну інваріантність SHA-256, `deepStrictEqual` між усіма ORM/рівнями NodeLINQ та `for`-еталоном, а також `EXPLAIN QUERY PLAN` для W4 pushdown.
