# Модуль `src/contracts`

## [MEMORY & RUNTIME SPEC]
- **Allocations**: 0 рантайм-алокацій (лише типи TypeScript, повністю стираються при `node` type stripping).
- **Role**: `Contract` — публічні інтерфейси `Seq`, `IntegerTypedSeq`, `IEnumerable`, `IOrderedEnumerable`, `ShapeDescriptor`, `PipelineStage`, `Domain<S>`, `Lower<S, T>`.
- **Dependencies**: `src/config/linq.config.ts` (`import type` only).
