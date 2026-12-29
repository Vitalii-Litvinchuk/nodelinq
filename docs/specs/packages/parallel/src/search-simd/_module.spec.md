# Модульна специфікація `packages/parallel/src/search-simd/` (`_module.spec.md`)

- **Origin**: `PreExisting`
- **InheritanceMode**: `StrictCanonical`
- **BoundedContext**: Опційний Wasm SIMD v128 пошук байтів (`@nodelinq/parallel/search-simd`)

## [MEMORY & RUNTIME SPEC]
- Лінива ініціалізація Wasm-модуля виключно всередині `async createSimdByteSearchValues()` (0 top-level `await`).
- Для буферів менше порогу `simdThresholdBytes` або при вимкненому Wasm SIMD автоматично працює скалярний `Uint32Array(8)` fallback.
- Структурно сумісний із `SearchValuesLike` без runtime-залежності від `@nodelinq/core/search/values`.
