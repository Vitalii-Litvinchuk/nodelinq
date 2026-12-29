# Модульна специфікація `packages/async/src/internal/` (`_module.spec.md`)

- **Origin**: `PreExisting`
- **InheritanceMode**: `StrictCanonical`
- **BoundedContext**: Внутрішній мультиплексор `AbortSignal` та `Deferred` для уникнення витоків слухачів та `MaxListenersExceededWarning`

## [MEMORY & RUNTIME SPEC]
- `WeakMap<AbortSignal, AbortHub>`: на один `AbortSignal` вішається рівно 1 слухач `abort`, що автоматично відписується при порожньому наборі підписників.
- Не входить у публічні `exports` пакета `@nodelinq/async`.
