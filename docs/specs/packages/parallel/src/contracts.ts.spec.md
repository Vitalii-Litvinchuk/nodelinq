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
Стадія конвеєра воркера: або серіалізований вираз (`fnSource`), або статичний ESM-експорт (`moduleUrl`, `exportName`) без `eval`.
### `ParallelSeq`
Контракт `ParallelSeq<T, S, TEnv>` із `withDegreeOfParallelism`, `withEnv`, `asUnordered`, `where`, `select`, `whereModule`, `selectModule`, `aggregate`, `aggregateModule`, `$`, `toArray`.
### `NumericPolicyValue`
Об'єднання допустимих політик `NumericPolicy`.
