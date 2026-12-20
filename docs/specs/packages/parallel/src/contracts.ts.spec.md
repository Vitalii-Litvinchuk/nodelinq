# Специфікація `packages/parallel/src/contracts.ts`

- **Role**: `Contract`

## Символи
### `ParallelPartitioning`
Режим розбиття (`range` | `chunk`).
### `ParallelFallbackMode`
Поведінка при недоступності `new Function` (`sequential` | `throw`).
### `ParallelOptions`
Конфігурація паралелізму (`degreeOfParallelism`, `partitioning`, `preserveOrder`, `env`, `minElementsThreshold`, `signal`, `fallbackMode`).
### `ParallelStage`
Серіалізована стадія (`where` / `select` як текст функції).
### `ParallelSeq`
Контракт `ParallelSeq<T, S, TEnv>` із `withDegreeOfParallelism`, `withEnv`, `asUnordered`, `where`, `select`, `aggregate`, `$`, `toArray`.
### `NumericPolicyValue`
Об'єднання допустимих політик `NumericPolicy`.
