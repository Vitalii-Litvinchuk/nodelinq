# Модульна специфікація `packages/core/src/search/values/` (`_module.spec.md`)

- **Origin**: `PreExisting`
- **InheritanceMode**: `StrictCanonical`
- **BoundedContext**: Векторизований/бітмасковий пошук символів, байтів та множин підрядків (`@nodelinq/core/search/values`)

## [MEMORY & RUNTIME SPEC]
- ASCII/Latin1 символи та байти індексуються через `Uint32Array(8)` бітмаску за O(1) без алокацій під час пошуку.
- Множини підрядків до 16 елементів використовують екранований ReDoS-безпечний RegExp, >16 — плоский `Int32Array` CSR-автомат Ахо–Корасік без об'єктних вузлів.
