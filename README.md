# NodeLINQ (`@nodelinq/*`)

[![CI](https://img.shields.io/github/actions/workflow/status/Vitalii-Litvinchuk/nodelinq/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/Vitalii-Litvinchuk/nodelinq/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/@nodelinq/core?style=flat-square&label=%40nodelinq%2Fcore)](https://www.npmjs.com/package/@nodelinq/core)
[![npm downloads](https://img.shields.io/npm/dm/@nodelinq/core?style=flat-square)](https://www.npmjs.com/package/@nodelinq/core)
[![install size](https://packagephobia.com/badge?p=@nodelinq/core)](https://packagephobia.com/result?p=@nodelinq/core)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22.0.0-339933?style=flat-square)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](./LICENSE)

> [!WARNING]
> **Vibecoded project** — Built with AI-assisted iteration. Core invariants, TypeScript type-tests (including negative `@ts-expect-error` checks), tarball checks, and cross-DB parity/benchmark suites run in CI, but this ecosystem is still young—audit and pin exact versions before using it in critical production systems.

Shape-preserving, lazy LINQ ecosystem for **Node.js 22+**, with compiled ESM builds, fused early-exit sync pipelines, micro-batched async streams, explicit-env `worker_threads` parallel passes, SQL pushdown adapters, incremental live views, and ESLint/Oxlint rules.

## Packages

| Package | Version | Role | Runtime Deps |
| :--- | :--- | :--- | :--- |
| [`@nodelinq/core`](./packages/core) | `0.4.0` | Lazy shape-preserving `Seq<T, S>`, `$()`, `asEnumerable()`, `Linq`, opt-in `./bridge` & `./bridge-linq`, `.numeric()` policies, `strictFloat`, plus tree-shakeable `./collections/ring-buffer`, `./time`, `./time/testing` | `0` |
| [`@nodelinq/async`](./packages/async) | `0.4.0` | Micro-batched `AsyncSeq<T, S>`, `asyncFromBatches()`, `isThenable`, bounded concurrency, `AbortSignal`, `Symbol.asyncDispose`, `Readable`, plus tree-shakeable `./channels` & `./timers` (`PeriodicTimer`) | `@nodelinq/core` |
| [`@nodelinq/parallel`](./packages/parallel) | `0.4.0` | Multi-core `where` / `select` / `aggregate` pipelines on `worker_threads` using static ESM worker files (no `eval`), `SharedArrayBuffer` 2-pass compaction, explicit `env`, and CSP-safe `whereModule` / `selectModule` stages | `@nodelinq/core` |
| [`@nodelinq/eslint-plugin`](./packages/eslint-plugin) | `0.4.0` | ESLint v9+ / v10 (Flat Config) & Oxlint plugin providing numeric safety rules (`lossy-integer-conversion`, `lossy-float-conversion`) and `configs.grid` pipeline/render safety rules | `0` |
| [`@nodelinq/queryable`](./packages/queryable) | `0.4.0` | Type-safe Column Proxy SQL query pushdown (`sqlite` / `postgres`) with zero native deps and structural Kysely / Drizzle adapters | `@nodelinq/core` |
| [`@nodelinq/live`](./packages/live) | `0.4.0` | Incremental keyed collections and O(log N) B-Tree indexed live views with delta coalescing, Top-K suppression, `LiveParam`, and `using` disposal | `@nodelinq/core` |
| [`@nodelinq/grid`](./packages/grid) | `0.4.0` | Headless data grid state, sealed Read/Write pipeline builder, `StagingOverlay` (Undo/Redo, HTTP 207 partial commits), base-62 fractional indexing, and `Ctrl+V` clipboard parser | `@nodelinq/core` |

## Quick Example

```ts
import '@nodelinq/core/bridge';

const active = users.$.where((u) => u.active).orderBy((u) => u.name).$;        // User[]
const clean  = 'h e l l o'.$.where((c) => c !== ' ').$;                        // 'hello'
const scaled = new Float64Array([1, 2, 3]).$.select((p) => p * 1.2).$;         // Float64Array
const groups = 'aabbc'.$.groupBy((c) => c).$;                                  // Map { 'a' => 'aa', 'b' => 'bb', 'c' => 'c' }
const ints   = new Int32Array([1, 3]).$.select((x) => x * 1.5).numeric('round').$;
```

## AI Agent & Documentation Support

- **Bundled Agent Skill**: `@nodelinq/core` ships `skills/nodelinq-usage/SKILL.md` inside its npm tarball (`npx skills sync`).
- **Context7**: indexed via [`context7.json`](./context7.json).
- **Contributors & Coding Agents**: see [`AGENTS.md`](./AGENTS.md) and [`CONTRIBUTING.md`](./CONTRIBUTING.md).

## Performance & Benchmarks

See [`samples/orms/RESULTS.md`](./samples/orms/RESULTS.md) for the reproducible two-pass (`tinybench` + V8 `HeapProfiler.startSampling` & GC pause telemetry) benchmark report across **SQLite (`node:sqlite`)** and **PostgreSQL 17**, comparing `@nodelinq/core`, `@nodelinq/async`, `@nodelinq/queryable`, Kysely, Drizzle ORM, raw drivers, `Array.prototype`, `for` loops, and ES2025 `Iterator Helpers`.

**Honest positioning:** `@nodelinq` is not a replacement for SQL. Push `WHERE`, `SELECT`, `GROUP BY`, and `MAX` to the database whenever possible; use `@nodelinq` for competitive declarative in-memory pipelines, near-native early-stop streaming, and lower GC pressure when processing streams or collections in Node.js.

## Development Commands

```bash
npm ci --ignore-scripts
npm run build
npm run check:workspace
npm run check:sensitive
npm run typecheck
npm test
npm run pack:verify
npm run verify:tree-shaking
```

## License

[MIT](./LICENSE)
