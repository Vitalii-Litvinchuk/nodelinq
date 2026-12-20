# Паспорт проєкту (`PROJECT_PROFILE.spec.md`)

- **Origin**: `Greenfield`
- **InheritanceMode**: `StrictCanonical`
- **Runtime**: `Node.js >= 24 (native type stripping, erasableSyntaxOnly: true)`
- **Dependencies**: `0 runtime dependencies`
- **Language Policy**: `Source code, JSDoc, error messages, and README.md in English; internal docs in Ukrainian`

## Архітектура (Flat-Star DAG)
```
CompositionRoot (src/core/index.ts, src/core/sequence.ts, src/bridge/bridge.ts, src/bridge/bridge-linq.ts)
  ├── Atom (src/core/source-dispatcher.ts)
  ├── Atom (src/core/stage-optimizer.ts)
  ├── Atom (src/core/pipeline-runner.ts)
  ├── Atom (src/core/sequence-sinks.ts)
  ├── Atom (src/core/ordered-sort.ts)
  ├── Atom (src/core/hash-lookup.ts)
  ├── Adapter (src/bridge/bridge-installer.ts)
  ├── Config (src/config/linq.config.ts)
  └── Contract (src/contracts/linq.types.ts, src/bridge/bridge.d.ts)
```

Жоден `Atom` не імпортує інший `Atom` — усі вони спілкуються через `Contract` і `Config` під координацією `CompositionRoot`.
