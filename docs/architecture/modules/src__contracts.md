# Підсистема: `src/contracts`

Повернутися до [README.md](../README.md).

```mermaid
flowchart LR
    classDef local fill:#0f172a,stroke:#34d399,stroke-width:1.5px,color:#ecfdf5
    classDef external fill:#111827,stroke:#94a3b8,stroke-width:1px,color:#e2e8f0
    s_src_contracts_linq_types_ts["src/contracts/linq.types.ts"]:::local
    s_src_bridge_bridge_installer_ts["src/bridge/bridge-installer.ts"]:::external
    s_src_bridge_bridge_linq_d_ts["src/bridge/bridge-linq.d.ts"]:::external
    s_src_bridge_bridge_d_ts["src/bridge/bridge.d.ts"]:::external
    s_src_core_hash_lookup_ts["src/core/hash-lookup.ts"]:::external
    s_src_core_index_ts["src/core/index.ts"]:::external
    s_src_core_ordered_sort_ts["src/core/ordered-sort.ts"]:::external
    s_src_core_pipeline_runner_ts["src/core/pipeline-runner.ts"]:::external
    s_src_core_sequence_sinks_ts["src/core/sequence-sinks.ts"]:::external
    s_src_core_sequence_ts["src/core/sequence.ts"]:::external
    s_src_core_source_dispatcher_ts["src/core/source-dispatcher.ts"]:::external
    s_src_core_stage_optimizer_ts["src/core/stage-optimizer.ts"]:::external
    s_src_bridge_bridge_installer_ts -->|"TypeOnlyImport"| s_src_contracts_linq_types_ts
    s_src_bridge_bridge_linq_d_ts -->|"TypeOnlyImport"| s_src_contracts_linq_types_ts
    s_src_bridge_bridge_d_ts -->|"TypeOnlyImport"| s_src_contracts_linq_types_ts
    s_src_contracts_linq_types_ts -->|"ExtendsClass"| s_src_bridge_bridge_linq_d_ts
    s_src_core_hash_lookup_ts -->|"TypeOnlyImport"| s_src_contracts_linq_types_ts
    s_src_core_index_ts -->|"TypeOnlyImport"| s_src_contracts_linq_types_ts
    s_src_core_index_ts -->|"BarrelReExport"| s_src_contracts_linq_types_ts
    s_src_core_ordered_sort_ts -->|"TypeOnlyImport"| s_src_contracts_linq_types_ts
    s_src_core_pipeline_runner_ts -->|"TypeOnlyImport"| s_src_contracts_linq_types_ts
    s_src_core_sequence_sinks_ts -->|"TypeOnlyImport"| s_src_contracts_linq_types_ts
    s_src_core_sequence_ts -->|"TypeOnlyImport"| s_src_contracts_linq_types_ts
    s_src_core_sequence_ts -->|"ExtendsClass"| s_src_contracts_linq_types_ts
    s_src_core_sequence_ts -->|"ImplementsInterface"| s_src_contracts_linq_types_ts
    s_src_core_source_dispatcher_ts -->|"TypeOnlyImport"| s_src_contracts_linq_types_ts
    s_src_core_stage_optimizer_ts -->|"TypeOnlyImport"| s_src_contracts_linq_types_ts
```
