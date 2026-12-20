# Підсистема: `src/bridge`

Повернутися до [README.md](../README.md).

```mermaid
flowchart LR
    classDef local fill:#0f172a,stroke:#34d399,stroke-width:1.5px,color:#ecfdf5
    classDef external fill:#111827,stroke:#94a3b8,stroke-width:1px,color:#e2e8f0
    s_src_bridge_bridge_installer_ts["src/bridge/bridge-installer.ts"]:::local
    s_src_bridge_bridge_linq_d_ts["src/bridge/bridge-linq.d.ts"]:::local
    s_src_bridge_bridge_linq_ts["src/bridge/bridge-linq.ts"]:::local
    s_src_bridge_bridge_d_ts["src/bridge/bridge.d.ts"]:::local
    s_src_bridge_bridge_ts["src/bridge/bridge.ts"]:::local
    s_src_config_linq_config_ts["src/config/linq.config.ts"]:::external
    s_src_contracts_linq_types_ts["src/contracts/linq.types.ts"]:::external
    s_src_core_errors_ts["src/core/errors.ts"]:::external
    s_src_core_sequence_ts["src/core/sequence.ts"]:::external
    s_src_core_index_ts["src/core/index.ts"]:::external
    s_tests_bridge_and_numeric_test_ts["tests/bridge-and-numeric.test.ts"]:::external
    s_tests_core_and_shapes_test_ts["tests/core-and-shapes.test.ts"]:::external
    s_src_bridge_bridge_installer_ts -->|"RuntimeImport"| s_src_config_linq_config_ts
    s_src_bridge_bridge_installer_ts -->|"TypeOnlyImport"| s_src_contracts_linq_types_ts
    s_src_bridge_bridge_installer_ts -->|"RuntimeImport"| s_src_core_errors_ts
    s_src_bridge_bridge_linq_d_ts -->|"TypeOnlyImport"| s_src_contracts_linq_types_ts
    s_src_bridge_bridge_linq_ts -->|"RuntimeImport"| s_src_config_linq_config_ts
    s_src_bridge_bridge_linq_ts -->|"RuntimeImport"| s_src_core_sequence_ts
    s_src_bridge_bridge_linq_ts -->|"RuntimeImport"| s_src_bridge_bridge_installer_ts
    s_src_bridge_bridge_d_ts -->|"TypeOnlyImport"| s_src_contracts_linq_types_ts
    s_src_bridge_bridge_ts -->|"RuntimeImport"| s_src_core_sequence_ts
    s_src_bridge_bridge_ts -->|"RuntimeImport"| s_src_bridge_bridge_installer_ts
    s_src_contracts_linq_types_ts -->|"ExtendsClass"| s_src_bridge_bridge_linq_d_ts
    s_src_core_index_ts -->|"ExtendsClass"| s_src_bridge_bridge_linq_d_ts
    s_tests_bridge_and_numeric_test_ts -->|"RuntimeImport"| s_src_bridge_bridge_installer_ts
    s_tests_core_and_shapes_test_ts -->|"ExtendsClass"| s_src_bridge_bridge_linq_d_ts
```
