# Модуль `src/bridge`

## [MEMORY & RUNTIME SPEC]
- **Allocations**: Одноразова інсталяція 2 неперелічуваних іменованих властивостей (`asEnumerable`, `$` або `linq`) на 6 прототипах. Захист версій через `Symbol.for('nodelinq.bridge')`.
- **V8 Invariants**: Заборонено змінювати індексні властивості, `Symbol.iterator`, `constructor`, `Symbol.species`. Усі протектори V8 залишаються цілими.
- **Role**: Ізольована I/O-межа глобальної мутації прототипів (`Adapter`).
