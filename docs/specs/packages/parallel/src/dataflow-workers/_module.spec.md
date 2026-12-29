# Модульна специфікація `packages/parallel/src/dataflow-workers/` (`_module.spec.md`)

- **Origin**: `PreExisting`
- **InheritanceMode**: `StrictCanonical`
- **BoundedContext**: Багатопотокові worker-блоки Dataflow (`@nodelinq/parallel/dataflow-workers`) без `eval: true`

## [MEMORY & RUNTIME SPEC]
- Статичний ESM воркер `worker-block-entry.js` завантажує цільовий модуль через `moduleUrl` + `exportName` (сумісно з `--disallow-code-generation-from-strings`).
- Структурно сумісний із `IPropagatorBlock` / `ITargetBlock` (`linkTo` без жорсткої залежності на `@nodelinq/async`).
- Передає `transferables` (зокрема `ArrayBuffer`) з прозорим fallback на structured clone.
