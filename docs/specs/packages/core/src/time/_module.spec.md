# Модульна специфікація `packages/core/src/time/` (`_module.spec.md`)

- **Origin**: `PreExisting`
- **InheritanceMode**: `StrictCanonical`
- **BoundedContext**: Ізоморфний контракт часу `TimeProvider` та `ITimer` (`node` / `browser`)

## [MEMORY & RUNTIME SPEC]
- Монотонний годинник (`getTimestamp`) і настінний час (`getUtcNow`) розділені без залежності настінного API на `Temporal` у сигнатурі.
- Довгі інтервали > `0x7fffffff` (24.8 доби) сегментуються автоматично.
- Без top-level синглтона (`getSystemTimeProvider()` ініціалізується ліниво) та без синтаксису `using` усередині дистрибутива.
