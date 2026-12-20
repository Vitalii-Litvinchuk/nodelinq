# Граф Композиційних Залежностей (`COMPOSITION_GRAPH.md`)

Повернутися до [README.md](./README.md).

## 1. Візуалізація DI, Портів, Адаптерів, ООП та Диспетчеризації
```mermaid
flowchart TD
    classDef CompositionRoot fill:#1e293b,stroke:#38bdf8,stroke-width:2px,color:#f8fafc
    classDef Atom fill:#0f172a,stroke:#34d399,stroke-width:1.5px,color:#ecfdf5
    classDef Adapter fill:#1e1b4b,stroke:#a78bfa,stroke-width:1.5px,color:#f5f3ff
    classDef Contract fill:#172554,stroke:#60a5fa,stroke-dasharray:4 2,color:#eff6ff
    classDef Config fill:#27272a,stroke:#fbbf24,stroke-width:1.5px,color:#fefce8
    classDef SharedLeaf fill:#111827,stroke:#94a3b8,stroke-width:1px,color:#e2e8f0
    classDef loneBlock fill:#451a03,stroke:#f97316,stroke-dasharray:6 3,stroke-width:2.5px,color:#fff7ed
    classDef violation fill:#450a0a,stroke:#ef4444,stroke-width:3px,color:#fef2f2
    n_src_bridge_bridge_installer_ts["bridge-installer.ts (Adapter)"]:::Adapter
    n_src_bridge_bridge_linq_d_ts["bridge-linq.d.ts (Contract)"]:::Contract
    n_src_bridge_bridge_linq_ts["bridge-linq.ts (CompositionRoot)"]:::CompositionRoot
    n_src_bridge_bridge_d_ts["bridge.d.ts (Contract)"]:::Contract
    n_src_bridge_bridge_ts["bridge.ts (CompositionRoot)"]:::CompositionRoot
    n_src_config_linq_config_ts["linq.config.ts (Config)"]:::Config
    n_src_contracts_linq_types_ts["linq.types.ts (Contract)"]:::Contract
    n_src_core_errors_ts["errors.ts (Config)"]:::Config
    n_src_core_hash_lookup_ts["hash-lookup.ts (Atom)"]:::Atom
    n_src_core_index_ts["index.ts (CompositionRoot)"]:::CompositionRoot
    n_src_core_ordered_sort_ts["ordered-sort.ts (Atom)"]:::Atom
    n_src_core_pipeline_runner_ts["pipeline-runner.ts (Atom)"]:::Atom
    n_src_core_sequence_sinks_ts["sequence-sinks.ts (Atom)"]:::Atom
    n_src_core_sequence_ts["sequence.ts (CompositionRoot)"]:::CompositionRoot
    n_src_core_source_dispatcher_ts["source-dispatcher.ts (Atom)"]:::Atom
    n_src_core_stage_optimizer_ts["stage-optimizer.ts (Atom)"]:::Atom
    n_tests_bench_ts["bench.ts (Atom)"]:::Atom
    n_tests_bridge_and_numeric_test_ts["bridge-and-numeric.test.ts (Test)"]:::SharedLeaf
    n_tests_core_and_shapes_test_ts["core-and-shapes.test.ts (Test)"]:::SharedLeaf
    n_seam_Seam["Seam (Contract)"]:::Contract
    n_seam_Contracts___Shapes["Contracts & Shapes (Contract)"]:::Contract
    n_seam_Config___Messages["Config & Messages (Contract)"]:::Contract
    n_seam_Source_Dispatch["Source Dispatch (Contract)"]:::Contract
    n_seam_Pipeline_Engine["Pipeline Engine (Contract)"]:::Contract
    n_seam_Materialization_Sinks["Materialization Sinks (Contract)"]:::Contract
    n_seam_Opt_in_Bridge["Opt-in Bridge (Contract)"]:::Contract
    n_src_bridge_bridge_installer_ts -->|"RuntimeImport"| n_src_config_linq_config_ts
    n_src_bridge_bridge_installer_ts -->|"RuntimeImport"| n_src_core_errors_ts
    n_src_bridge_bridge_linq_ts -->|"RuntimeImport"| n_src_config_linq_config_ts
    n_src_bridge_bridge_linq_ts -->|"RuntimeImport"| n_src_core_sequence_ts
    n_src_bridge_bridge_linq_ts -->|"RuntimeImport"| n_src_bridge_bridge_installer_ts
    n_src_bridge_bridge_ts -->|"RuntimeImport"| n_src_core_sequence_ts
    n_src_bridge_bridge_ts -->|"RuntimeImport"| n_src_bridge_bridge_installer_ts
    n_src_contracts_linq_types_ts -->|"ExtendsClass"| n_src_bridge_bridge_linq_d_ts
    n_src_core_index_ts -->|"RuntimeImport"| n_src_core_sequence_ts
    n_src_core_index_ts -->|"ExtendsClass"| n_src_bridge_bridge_linq_d_ts
    n_src_core_pipeline_runner_ts -->|"RuntimeImport"| n_src_config_linq_config_ts
    n_src_core_sequence_sinks_ts -->|"RuntimeImport"| n_src_config_linq_config_ts
    n_src_core_sequence_sinks_ts -->|"RuntimeImport"| n_src_core_errors_ts
    n_src_core_sequence_ts -->|"RuntimeImport"| n_src_config_linq_config_ts
    n_src_core_sequence_ts -->|"RuntimeImport"| n_src_core_hash_lookup_ts
    n_src_core_sequence_ts -->|"RuntimeImport"| n_src_core_ordered_sort_ts
    n_src_core_sequence_ts -->|"RuntimeImport"| n_src_core_pipeline_runner_ts
    n_src_core_sequence_ts -->|"RuntimeImport"| n_src_core_sequence_sinks_ts
    n_src_core_sequence_ts -->|"RuntimeImport"| n_src_core_source_dispatcher_ts
    n_src_core_sequence_ts -->|"RuntimeImport"| n_src_core_stage_optimizer_ts
    n_src_core_sequence_ts -->|"ExtendsClass"| n_src_contracts_linq_types_ts
    n_src_core_sequence_ts -->|"ImplementsInterface"| n_src_contracts_linq_types_ts
    n_src_core_source_dispatcher_ts -->|"RuntimeImport"| n_src_config_linq_config_ts
    n_src_core_source_dispatcher_ts -->|"RuntimeImport"| n_src_core_errors_ts
    n_src_core_stage_optimizer_ts -->|"RuntimeImport"| n_src_config_linq_config_ts
    n_tests_bench_ts -->|"RuntimeImport"| n_src_core_index_ts
    n_tests_bridge_and_numeric_test_ts -->|"RuntimeImport"| n_src_bridge_bridge_installer_ts
    n_tests_bridge_and_numeric_test_ts -->|"RuntimeImport"| n_src_config_linq_config_ts
    n_tests_bridge_and_numeric_test_ts -->|"RuntimeImport"| n_src_core_index_ts
    n_tests_core_and_shapes_test_ts -->|"RuntimeImport"| n_src_core_index_ts
    n_tests_core_and_shapes_test_ts -->|"ExtendsClass"| n_src_bridge_bridge_linq_d_ts
```

## 2. Матриця Усіх Композиційних Ребер
| Джерело | Ціль | Шар | Тип зв’язку | Походження | Символ |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `src/bridge/bridge-linq.d.ts` | `ext:symbol:ArrayBufferLike` | `OopStructural` | `ExtendsClass` | `CodeAst` | `ArrayBufferLike` |
| `src/bridge/bridge.d.ts` | `ext:symbol:ArrayBufferLike` | `OopStructural` | `ExtendsClass` | `CodeAst` | `ArrayBufferLike` |
| `src/contracts/linq.types.ts` | `ext:symbol:ArrayConstructor` | `OopStructural` | `ExtendsClass` | `CodeAst` | `ArrayConstructor` |
| `src/contracts/linq.types.ts` | `ext:symbol:StringConstructor` | `OopStructural` | `ExtendsClass` | `CodeAst` | `StringConstructor` |
| `src/contracts/linq.types.ts` | `ext:symbol:SetConstructor` | `OopStructural` | `ExtendsClass` | `CodeAst` | `SetConstructor` |
| `src/contracts/linq.types.ts` | `ext:symbol:MapConstructor` | `OopStructural` | `ExtendsClass` | `CodeAst` | `MapConstructor` |
| `src/contracts/linq.types.ts` | `ext:symbol:IteratorConstructor` | `OopStructural` | `ExtendsClass` | `CodeAst` | `IteratorConstructor` |
| `src/contracts/linq.types.ts` | `src/bridge/bridge-linq.d.ts` | `OopStructural` | `ExtendsClass` | `CodeAst` | `Buffer` |
| `src/contracts/linq.types.ts` | `ext:symbol:Iterator` | `OopStructural` | `ExtendsClass` | `CodeAst` | `Iterator` |
| `src/contracts/linq.types.ts` | `ext:symbol:Iterable` | `OopStructural` | `ExtendsClass` | `CodeAst` | `Iterable` |
| `src/contracts/linq.types.ts` | `ext:symbol:T` | `OopStructural` | `ExtendsClass` | `CodeAst` | `T` |
| `src/core/errors.ts` | `ext:symbol:Error` | `OopStructural` | `ExtendsClass` | `CodeAst` | `Error` |
| `src/core/index.ts` | `src/bridge/bridge-linq.d.ts` | `OopStructural` | `ExtendsClass` | `CodeAst` | `Buffer` |
| `src/core/index.ts` | `ext:symbol:ArrayLike` | `OopStructural` | `ExtendsClass` | `CodeAst` | `ArrayLike` |
| `src/core/index.ts` | `ext:symbol:Iterable` | `OopStructural` | `ExtendsClass` | `CodeAst` | `Iterable` |
| `src/core/sequence.ts` | `ext:symbol:T` | `OopStructural` | `ExtendsClass` | `CodeAst` | `T` |
| `src/core/sequence.ts` | `src/contracts/linq.types.ts` | `OopStructural` | `ExtendsClass` | `CodeAst` | `Domain` |
| `src/core/sequence.ts` | `src/contracts/linq.types.ts` | `OopStructural` | `ImplementsInterface` | `CodeAst` | `IOrderedSeq` |
| `tests/core-and-shapes.test.ts` | `src/bridge/bridge-linq.d.ts` | `OopStructural` | `ExtendsClass` | `CodeAst` | `Array` |
| `seam:Seam` | `Canonical Path / Contract` | `DocsDeclared` | `CompassSeamLink` | `DocsDeclared` | `Seam` |
| `seam:Contracts & Shapes` | `src/contracts/linq.types.ts` (`ShapeDescriptor`, `PipelineStage`, `Seq`)` | `DocsDeclared` | `CompassSeamLink` | `DocsDeclared` | `Contracts & Shapes` |
| `seam:Config & Messages` | `src/config/linq.config.ts` (`MESSAGES`, `NUMERIC_RANGES`, `BRIDGE_CONFIG`)` | `DocsDeclared` | `CompassSeamLink` | `DocsDeclared` | `Config & Messages` |
| `seam:Source Dispatch` | `src/core/source-dispatcher.ts` (`detectShape`, `createSourceReader`)` | `DocsDeclared` | `CompassSeamLink` | `DocsDeclared` | `Source Dispatch` |
| `seam:Pipeline Engine` | `src/core/stage-optimizer.ts`, `src/core/pipeline-runner.ts` | `DocsDeclared` | `CompassSeamLink` | `DocsDeclared` | `Pipeline Engine` |
| `seam:Materialization Sinks` | `src/core/sequence-sinks.ts` (`lowerToShape`)` | `DocsDeclared` | `CompassSeamLink` | `DocsDeclared` | `Materialization Sinks` |
| `seam:Opt-in Bridge` | `src/bridge/bridge-installer.ts` (`installBridge`, `uninstallBridge`)` | `DocsDeclared` | `CompassSeamLink` | `DocsDeclared` | `Opt-in Bridge` |
