# Модульна специфікація `packages/core/src/time/testing/` (`_module.spec.md`)

- **Origin**: `PreExisting`
- **InheritanceMode**: `StrictCanonical`
- **BoundedContext**: Карантинний детермінований годинник для тестів (`@nodelinq/core/time/testing`)

## [MEMORY & RUNTIME SPEC]
- Повністю ізольований від prod-точки `@nodelinq/core/time`.
- Виконує таймери синхронно у впорядкованій за дедлайном черзі під час `advance()` без очікування реального годинника ОС.
