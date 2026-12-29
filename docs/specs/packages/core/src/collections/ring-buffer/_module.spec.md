# Модульна специфікація `packages/core/src/collections/ring-buffer/` (`_module.spec.md`)

- **Origin**: `PreExisting`
- **InheritanceMode**: `StrictCanonical`
- **BoundedContext**: Кільцевий буфер степеня двійки без залежностей (`@nodelinq/core/collections/ring-buffer`)

## [MEMORY & RUNTIME SPEC]
- Ємність вирівнюється до степеня двійки з бітовою маскою `(index) & mask`.
- При вилученні елемента (`shift`, `pop`, `clear`) слот занулюється (`undefined`), запобігаючи утриманню об’єктів у купі V8.
- Без top-level екземплярів та з `/* @__NO_SIDE_EFFECTS__ */` для повного tree-shaking.
