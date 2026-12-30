# Паспорт проєкту (`PROJECT_PROFILE.spec.md`)

- **Origin**: `PreExisting`
- **InheritanceMode**: `StrictCanonical`
- **Runtime**: `Node.js >= 22.0.0 (native type stripping, erasableSyntaxOnly: true) + Browser ESM`
- **Dependencies**: `0 runtime dependencies у @nodelinq/core і @nodelinq/eslint-plugin; однонапрямлена залежність async/parallel/queryable/live/grid -> @nodelinq/core`
- **Language Policy**: `Source code, JSDoc, error messages, tests, skills, and READMEs in English; internal docs in Ukrainian`

## Архітектура монорепозиторію (7 пакетів + 2 samples)
- `packages/core`: LINQ `Seq<T, S>`, `./bridge*`, `./collections/{ring-buffer,priority-queue,frozen}`, `./search/values`, `./time`, `./time/testing`
- `packages/async`: `AsyncSeq<T, S>`, `./register`, `./bridge*`, `./channels`, `./channels/prioritized`, `./timers`, `./rate-limiting`, `./resilience`, `./dataflow`
- `packages/parallel`: worker-pool PLINQ, `./register`, `./search-simd` (Wasm SIMD v128), `./dataflow-workers` (статичні ESM воркери)
- `packages/queryable`: type-safe SQL Pushdown (`sqlite`/`postgres`) + `./kysely`, `./drizzle`
- `packages/live`: B-Tree O(log N) інкрементальні колекції + `./channels-bridge`
- `packages/grid`: headless DI-конвеєр гріда, `StagingOverlay`, fractional indexing, `./clipboard`, `./fractional`
- `packages/eslint-plugin`: 18 правил (`lossy-*`, `configs.grid`, `configs.tree-shaking`, `configs.strict-type-checked`) + `./browser`
- `samples/studio` & `samples/orms`: Solid 2.0 клієнтська вітрина та крос-ДБ SQLite/PostgreSQL бенчмарк-стенд
