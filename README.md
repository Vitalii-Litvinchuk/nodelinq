# NodeLINQ (`@nodelinq/*`)

[![CI](https://img.shields.io/github/actions/workflow/status/Vitalii-Litvinchuk/nodelinq/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/Vitalii-Litvinchuk/nodelinq/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/@nodelinq/core?style=flat-square&label=%40nodelinq%2Fcore)](https://www.npmjs.com/package/@nodelinq/core)
[![npm downloads](https://img.shields.io/npm/dm/@nodelinq/core?style=flat-square)](https://www.npmjs.com/package/@nodelinq/core)
[![install size](https://packagephobia.com/badge?p=@nodelinq/core)](https://packagephobia.com/result?p=@nodelinq/core)
[![Node.js](https://img.shields.io/badge/node-%3E%3D24.0.0-339933?style=flat-square)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](./LICENSE)

> [!WARNING]
> **Vibecoded project** — This repository was built rapidly through AI-assisted ("vibecoded") development. Although core invariants are backed by automated tests, strict TypeScript type-tests (including negative `@ts-expect-error` checks), tarball hygiene checks, and cross-DB parity/benchmark suites, please review the code and pin exact versions before using it in critical production workloads.

Shape-preserving, lazy LINQ ecosystem for **Node.js 24+**, engineered for V8 hidden-class stability, native TypeScript type stripping (`erasableSyntaxOnly: true`), batched async streams, and multi-core `worker_threads` + `SharedArrayBuffer` execution.

## Packages

| Package | Version | Role | Runtime Deps |
| :--- | :--- | :--- | :--- |
| [`@nodelinq/core`](./packages/core) | `0.2.1` | Lazy shape-preserving `Seq<T, S>`, `$()`, `asEnumerable()`, `Linq`, opt-in `./bridge` (`.$`) & `./bridge-linq` (`.linq`), `.numeric()` integer policies, `strictFloat` warnings, bundled Agent Skill | `0` |
| [`@nodelinq/async`](./packages/async) | `0.2.1` | Micro-batched `AsyncSeq<T, S>`, `asyncFromBatches()` for cursor drivers, synchronous `isThenable` fast-path, bounded concurrency, `AbortSignal`, `Symbol.asyncDispose`, `Readable` shape preservation, `./register` & `./bridge` | `@nodelinq/core` |
| [`@nodelinq/parallel`](./packages/parallel) | `0.2.1` | Multi-core PLINQ on `worker_threads` with zero-copy `SharedArrayBuffer` 2-pass compaction, explicit `env`, lazy `unref()` pool, `./register` | `@nodelinq/core` |
| [`@nodelinq/eslint-plugin`](./packages/eslint-plugin) | `0.2.1` | ESLint v9+ (Flat Config) & Oxlint JS plugin providing `@nodelinq/lossy-integer-conversion` and `@nodelinq/lossy-float-conversion` (no silent autofix) | `0` |
| [`@nodelinq/queryable`](./packages/queryable) | `0.2.1` | Type-safe Column Proxy SQL Pushdown IR (`sqlite` / `postgres`) with zero native deps and structural Kysely / Drizzle adapters | `@nodelinq/core` |
| [`@nodelinq/live`](./packages/live) | `0.2.1` | Incremental keyed collections and O(log N) B-Tree indexed live LINQ views with delta coalescing, Top-K suppression, `LiveParam`, and `using` disposal | `@nodelinq/core` |
| [`@nodelinq/grid`](./packages/grid) | `0.2.1` | Headless deterministic DI Data Grid kernel with Typestate Read/Write pipelines, Unit-of-Work `StagingOverlay`, base-62 fractional indexing, and smart `Ctrl+V` parsing | `@nodelinq/core` |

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

See [`samples/orms/RESULTS.md`](./samples/orms/RESULTS.md) for the reproducible two-pass (`tinybench` + V8 `HeapProfiler.startSampling` & GC pause telemetry) benchmark report across **SQLite (`node:sqlite`)** and **PostgreSQL 17**, comparing `@nodelinq/core`, `@nodelinq/async`, Kysely, Drizzle ORM, raw drivers, `Array.prototype`, `for` loops, and ES2025 `Iterator Helpers`.

**Honest positioning:** `@nodelinq` is not a replacement for SQL. Push `WHERE`, `SELECT`, `GROUP BY`, and `MAX` to the database whenever possible; use `@nodelinq` for competitive declarative in-memory pipelines, near-native early-stop streaming, and lower GC pressure when processing streams or collections in Node.js.

## Development Commands

```bash
npm ci --ignore-scripts
npm run build
npm run typecheck
npm test
npm run pack:check
```

## License

[MIT](./LICENSE)
