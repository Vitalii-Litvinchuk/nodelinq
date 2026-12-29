# Модульна специфікація `packages/core/src/collections/frozen/` (`_module.spec.md`)

- **Origin**: `PreExisting`
- **InheritanceMode**: `StrictCanonical`
- **BoundedContext**: Незмінні read-optimized словники й множини (`@nodelinq/core/collections/frozen`)

## [MEMORY & RUNTIME SPEC]
- 4-стратегійний вибір при заморожуванні: `empty`/`small`, `int32-dense`, `fast-string` (`Object.setPrototypeOf(t, null)` без `Object.create(null)` і без `Object.freeze(t)` для збереження V8 fast properties), `length-mask-map`.
- Без жодних побічних ефектів на рівні модуля (`/* @__NO_SIDE_EFFECTS__ */`).
