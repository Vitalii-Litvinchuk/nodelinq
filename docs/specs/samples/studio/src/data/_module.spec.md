# Модуль `samples/studio/src/data`

Детермінований commerce-датасет (5 000 замовлень) і опціональний адаптер `fakeapi.dev` із фолбеком.

## [MEMORY & RUNTIME SPEC]
- Memory: плоскі незмінні масиви `OrderRecord[]` (~1 МБ)
- Network: опціонально до `fakeapi.dev` з `AbortSignal` та автофолбеком
- File roles: `CompositionRoot` (`seed.ts`), `Adapter` (`fakeapi.ts`)
