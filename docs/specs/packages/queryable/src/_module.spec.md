# Специфікація модуля `packages/queryable/src`

- **Package**: `@nodelinq/queryable`
- **Architecture**: Flat-Star DAG (Contract → Config → Atoms → Adapters → CompositionRoot)

## `[MEMORY & RUNTIME SPEC]`
- **Memory**: нуль алокацій нативних бінарників; легке незмінне дерево `QueryPlanIR` (тільки POJO/readonly-масиви).
- **Security**: усі значення передаються виключно через bound parameters (`?` / `$1..$N`); ідентифікатори проходять сувору перевірку `/^[A-Za-z_][A-Za-z0-9_]*$/`.
- **Runtime**: Node.js `>= 24.0.0`, `erasableSyntaxOnly: true`, `0` мутацій прототипів.
