# Модуль `packages/core/type-tests`

## [MEMORY & RUNTIME SPEC]
- **Allocations**: 0 рантайм-алокацій (лише compile-time перевірки через `tsc --noEmit`).
- **Role**: `Contract` — позитивні й негативні `@ts-expect-error` type-тести для ізольованого core, `./bridge` і `./bridge-linq`.
