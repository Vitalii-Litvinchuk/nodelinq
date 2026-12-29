# Модульна специфікація `packages/async/src/timers/` (`_module.spec.md`)

- **Origin**: `PreExisting`
- **InheritanceMode**: `StrictCanonical`
- **BoundedContext**: `PeriodicTimer` без дрейфу розкладу з ін’єкцією `TimeProviderLike` (`node` / `browser`)

## [MEMORY & RUNTIME SPEC]
- Коалесценція пропущених тіків у `_signaled`, односпоживацька модель, миттєве відхилення при `AbortSignal` та тихий `false` при `dispose()`.
- Без `using` у дистрибутиві; `[Symbol.dispose]` приєднується динамічно на екземплярі.
