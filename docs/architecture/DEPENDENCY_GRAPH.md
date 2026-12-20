# Модульний Граф Залежностей (`DEPENDENCY_GRAPH.md`)

Повернутися до [README.md](./README.md).

## 1. Імпорти, Type-Only та Barrel Re-Exports
```mermaid
flowchart LR
    classDef normal fill:#0f172a,stroke:#34d399,stroke-width:1.5px,color:#ecfdf5
    m_src_bridge_bridge_installer_ts["bridge-installer.ts"]:::normal
    m_src_bridge_bridge_linq_d_ts["bridge-linq.d.ts"]:::normal
    m_src_bridge_bridge_linq_ts["bridge-linq.ts"]:::normal
    m_src_bridge_bridge_d_ts["bridge.d.ts"]:::normal
    m_src_bridge_bridge_ts["bridge.ts"]:::normal
    m_src_config_linq_config_ts["linq.config.ts"]:::normal
    m_src_contracts_linq_types_ts["linq.types.ts"]:::normal
    m_src_core_errors_ts["errors.ts"]:::normal
    m_src_core_hash_lookup_ts["hash-lookup.ts"]:::normal
    m_src_core_index_ts["index.ts"]:::normal
    m_src_core_ordered_sort_ts["ordered-sort.ts"]:::normal
    m_src_core_pipeline_runner_ts["pipeline-runner.ts"]:::normal
    m_src_core_sequence_sinks_ts["sequence-sinks.ts"]:::normal
    m_src_core_sequence_ts["sequence.ts"]:::normal
    m_src_core_source_dispatcher_ts["source-dispatcher.ts"]:::normal
    m_src_core_stage_optimizer_ts["stage-optimizer.ts"]:::normal
    m_tests_bench_ts["bench.ts"]:::normal
    m_tests_bridge_and_numeric_test_ts["bridge-and-numeric.test.ts"]:::normal
    m_tests_core_and_shapes_test_ts["core-and-shapes.test.ts"]:::normal
    m_seam_Seam["Seam"]:::normal
    m_seam_Contracts___Shapes["Contracts & Shapes"]:::normal
    m_seam_Config___Messages["Config & Messages"]:::normal
    m_seam_Source_Dispatch["Source Dispatch"]:::normal
    m_seam_Pipeline_Engine["Pipeline Engine"]:::normal
    m_seam_Materialization_Sinks["Materialization Sinks"]:::normal
    m_seam_Opt_in_Bridge["Opt-in Bridge"]:::normal
    m_src_bridge_bridge_installer_ts --> m_src_config_linq_config_ts
    m_src_bridge_bridge_installer_ts -.->|"type"| m_src_contracts_linq_types_ts
    m_src_bridge_bridge_installer_ts --> m_src_core_errors_ts
    m_src_bridge_bridge_linq_d_ts -.->|"type"| m_src_contracts_linq_types_ts
    m_src_bridge_bridge_linq_ts --> m_src_config_linq_config_ts
    m_src_bridge_bridge_linq_ts --> m_src_core_sequence_ts
    m_src_bridge_bridge_linq_ts --> m_src_bridge_bridge_installer_ts
    m_src_bridge_bridge_d_ts -.->|"type"| m_src_contracts_linq_types_ts
    m_src_bridge_bridge_ts --> m_src_core_sequence_ts
    m_src_bridge_bridge_ts --> m_src_bridge_bridge_installer_ts
    m_src_core_hash_lookup_ts -.->|"type"| m_src_contracts_linq_types_ts
    m_src_core_index_ts -.->|"type"| m_src_contracts_linq_types_ts
    m_src_core_index_ts --> m_src_core_sequence_ts
    m_src_core_index_ts ==>|"re-export"| m_src_config_linq_config_ts
    m_src_core_index_ts ==>|"re-export"| m_src_core_errors_ts
    m_src_core_index_ts ==>|"re-export"| m_src_contracts_linq_types_ts
    m_src_core_ordered_sort_ts -.->|"type"| m_src_contracts_linq_types_ts
    m_src_core_pipeline_runner_ts --> m_src_config_linq_config_ts
    m_src_core_pipeline_runner_ts -.->|"type"| m_src_contracts_linq_types_ts
    m_src_core_sequence_sinks_ts --> m_src_config_linq_config_ts
    m_src_core_sequence_sinks_ts -.->|"type"| m_src_contracts_linq_types_ts
    m_src_core_sequence_sinks_ts --> m_src_core_errors_ts
    m_src_core_sequence_ts --> m_src_config_linq_config_ts
    m_src_core_sequence_ts -.->|"type"| m_src_contracts_linq_types_ts
    m_src_core_sequence_ts --> m_src_core_hash_lookup_ts
    m_src_core_sequence_ts --> m_src_core_ordered_sort_ts
    m_src_core_sequence_ts --> m_src_core_pipeline_runner_ts
    m_src_core_sequence_ts --> m_src_core_sequence_sinks_ts
    m_src_core_sequence_ts --> m_src_core_source_dispatcher_ts
    m_src_core_sequence_ts --> m_src_core_stage_optimizer_ts
    m_src_core_source_dispatcher_ts --> m_src_config_linq_config_ts
    m_src_core_source_dispatcher_ts -.->|"type"| m_src_contracts_linq_types_ts
    m_src_core_source_dispatcher_ts --> m_src_core_errors_ts
    m_src_core_stage_optimizer_ts --> m_src_config_linq_config_ts
    m_src_core_stage_optimizer_ts -.->|"type"| m_src_contracts_linq_types_ts
    m_tests_bench_ts --> m_src_core_index_ts
    m_tests_bridge_and_numeric_test_ts --> m_src_bridge_bridge_installer_ts
    m_tests_bridge_and_numeric_test_ts --> m_src_config_linq_config_ts
    m_tests_bridge_and_numeric_test_ts --> m_src_core_index_ts
    m_tests_core_and_shapes_test_ts --> m_src_core_index_ts
```

## 2. Цикли Залежностей (Tarjan SCC)
- `src/contracts/linq.types.ts` -> `src/bridge/bridge-linq.d.ts`

## 3. Метрики Зв’язаності Модулів (Fan-In / Fan-Out / Instability)
| Модуль | Роль | Підсистема | Fan-In | Fan-Out | Instability | CC |
| :--- | :--- | :--- | ---: | ---: | ---: | ---: |
| `src/contracts/linq.types.ts` | `Contract` | `src/contracts` | 14 | 9 | 0.39 | 1 |
| `src/config/linq.config.ts` | `Config` | `src/config` | 9 | 0 | 0 | 1 |
| `src/core/errors.ts` | `Config` | `src/core` | 4 | 1 | 0.2 | 1 |
| `src/bridge/bridge-installer.ts` | `Adapter` | `src/bridge` | 3 | 3 | 0.5 | 1 |
| `src/bridge/bridge-linq.d.ts` | `Contract` | `src/bridge` | 3 | 2 | 0.4 | 1 |
| `src/core/index.ts` | `CompositionRoot` | `src/core` | 3 | 8 | 0.73 | 1 |
| `src/core/sequence.ts` | `CompositionRoot` | `src/core` | 3 | 12 | 0.8 | 1 |
| `src/core/hash-lookup.ts` | `Atom` | `src/core` | 1 | 1 | 0.5 | 1 |
| `src/core/ordered-sort.ts` | `Atom` | `src/core` | 1 | 1 | 0.5 | 1 |
| `src/core/pipeline-runner.ts` | `Atom` | `src/core` | 1 | 2 | 0.67 | 1 |
| `src/core/sequence-sinks.ts` | `Atom` | `src/core` | 1 | 3 | 0.75 | 1 |
| `src/core/source-dispatcher.ts` | `Atom` | `src/core` | 1 | 3 | 0.75 | 1 |
| `src/core/stage-optimizer.ts` | `Atom` | `src/core` | 1 | 2 | 0.67 | 1 |
| `seam:Config & Messages` | `Contract` | `platform-seams` | 0 | 1 | 1 | 1 |
| `seam:Contracts & Shapes` | `Contract` | `platform-seams` | 0 | 1 | 1 | 1 |
| `seam:Materialization Sinks` | `Contract` | `platform-seams` | 0 | 1 | 1 | 1 |
| `seam:Opt-in Bridge` | `Contract` | `platform-seams` | 0 | 1 | 1 | 1 |
| `seam:Pipeline Engine` | `Contract` | `platform-seams` | 0 | 1 | 1 | 1 |
| `seam:Seam` | `Contract` | `platform-seams` | 0 | 1 | 1 | 1 |
| `seam:Source Dispatch` | `Contract` | `platform-seams` | 0 | 1 | 1 | 1 |
| `src/bridge/bridge-linq.ts` | `CompositionRoot` | `src/bridge` | 0 | 3 | 1 | 1 |
| `src/bridge/bridge.d.ts` | `Contract` | `src/bridge` | 0 | 2 | 1 | 1 |
| `src/bridge/bridge.ts` | `CompositionRoot` | `src/bridge` | 0 | 2 | 1 | 1 |
| `tests/bench.ts` | `Atom` | `tests` | 0 | 2 | 1 | 1 |
| `tests/bridge-and-numeric.test.ts` | `Test` | `tests` | 0 | 5 | 1 | 1 |
| `tests/core-and-shapes.test.ts` | `Test` | `tests` | 0 | 5 | 1 | 1 |
