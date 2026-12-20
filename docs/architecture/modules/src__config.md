# Підсистема: `src/config`

Повернутися до [README.md](../README.md).

```mermaid
flowchart LR
    classDef local fill:#0f172a,stroke:#34d399,stroke-width:1.5px,color:#ecfdf5
    classDef external fill:#111827,stroke:#94a3b8,stroke-width:1px,color:#e2e8f0
    s_src_config_linq_config_ts["src/config/linq.config.ts"]:::local
    s_src_bridge_bridge_installer_ts["src/bridge/bridge-installer.ts"]:::external
    s_src_bridge_bridge_linq_ts["src/bridge/bridge-linq.ts"]:::external
    s_src_core_index_ts["src/core/index.ts"]:::external
    s_src_core_pipeline_runner_ts["src/core/pipeline-runner.ts"]:::external
    s_src_core_sequence_sinks_ts["src/core/sequence-sinks.ts"]:::external
    s_src_core_sequence_ts["src/core/sequence.ts"]:::external
    s_src_core_source_dispatcher_ts["src/core/source-dispatcher.ts"]:::external
    s_src_core_stage_optimizer_ts["src/core/stage-optimizer.ts"]:::external
    s_tests_bridge_and_numeric_test_ts["tests/bridge-and-numeric.test.ts"]:::external
    s_src_bridge_bridge_installer_ts -->|"RuntimeImport"| s_src_config_linq_config_ts
    s_src_bridge_bridge_linq_ts -->|"RuntimeImport"| s_src_config_linq_config_ts
    s_src_core_index_ts -->|"BarrelReExport"| s_src_config_linq_config_ts
    s_src_core_pipeline_runner_ts -->|"RuntimeImport"| s_src_config_linq_config_ts
    s_src_core_sequence_sinks_ts -->|"RuntimeImport"| s_src_config_linq_config_ts
    s_src_core_sequence_ts -->|"RuntimeImport"| s_src_config_linq_config_ts
    s_src_core_source_dispatcher_ts -->|"RuntimeImport"| s_src_config_linq_config_ts
    s_src_core_stage_optimizer_ts -->|"RuntimeImport"| s_src_config_linq_config_ts
    s_tests_bridge_and_numeric_test_ts -->|"RuntimeImport"| s_src_config_linq_config_ts
```
