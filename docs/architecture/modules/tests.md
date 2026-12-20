# Підсистема: `tests`

Повернутися до [README.md](../README.md).

```mermaid
flowchart LR
    classDef local fill:#0f172a,stroke:#34d399,stroke-width:1.5px,color:#ecfdf5
    classDef external fill:#111827,stroke:#94a3b8,stroke-width:1px,color:#e2e8f0
    s_tests_bench_ts["tests/bench.ts"]:::local
    s_tests_bridge_and_numeric_test_ts["tests/bridge-and-numeric.test.ts"]:::local
    s_tests_core_and_shapes_test_ts["tests/core-and-shapes.test.ts"]:::local
    s_src_core_index_ts["src/core/index.ts"]:::external
    s_src_bridge_bridge_installer_ts["src/bridge/bridge-installer.ts"]:::external
    s_src_config_linq_config_ts["src/config/linq.config.ts"]:::external
    s_src_bridge_bridge_linq_d_ts["src/bridge/bridge-linq.d.ts"]:::external
    s_tests_bench_ts -->|"RuntimeImport"| s_src_core_index_ts
    s_tests_bridge_and_numeric_test_ts -->|"RuntimeImport"| s_src_bridge_bridge_installer_ts
    s_tests_bridge_and_numeric_test_ts -->|"RuntimeImport"| s_src_config_linq_config_ts
    s_tests_bridge_and_numeric_test_ts -->|"RuntimeImport"| s_src_core_index_ts
    s_tests_core_and_shapes_test_ts -->|"RuntimeImport"| s_src_core_index_ts
    s_tests_core_and_shapes_test_ts -->|"ExtendsClass"| s_src_bridge_bridge_linq_d_ts
```
