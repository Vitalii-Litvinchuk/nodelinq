# Модульна специфікація `scripts/` (`_module.spec.md`)

- **Origin**: `Greenfield`
- **InheritanceMode**: `StrictCanonical`
- **BoundedContext**: Інфраструктурні скрипти збірки, пакування та валідації інваріантів монорепозиторію NodeLINQ

## [MEMORY & RUNTIME SPEC]
- Кожен скрипт виконується автономно в Node.js `>= 24.0.0` без зовнішніх CLI-залежностей, повертаючи ненульовий код виходу при порушенні контракту.
