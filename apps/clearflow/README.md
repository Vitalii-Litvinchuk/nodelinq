# ClearFlow — Real-Time Order & Fraud Clearinghouse

End-to-end sequential application exercising **100% of all 7 `@nodelinq/*` packages and Waves 1–5 subpaths** in one continuous workflow:

1. **Ingress & Perimeter**: Wasm SIMD v128 byte scanning (`@nodelinq/parallel/search-simd`), Aho-Corasick / bitset text scanning (`@nodelinq/core/search/values`), immutable lookup catalogs (`@nodelinq/core/collections/frozen`), grapheme-safe normalization + `.numeric()` + `strictFloat` (`@nodelinq/core`), and all 6 rate limiters (`@nodelinq/async/rate-limiting`).
2. **Queues & Dataflow Mesh**: `BoundedChannel` (`wait` / `dropOldest`), `UnboundedPrioritizedChannel` (`PriorityQueue`), `PeriodicTimer`, and TPL Dataflow (`Buffer`, `Transform`, `TransformMany`, 2PC non-greedy `JoinBlock`, `BatchedJoinBlock`, `Broadcast`, `WriteOnce`, `Batch`, `Action`, `nullTarget`).
3. **Partner Gateway & Resilience**: Loopback HTTP simulator with fault injection (`healthy`, `slow`, `flaky-503`, `rate-limited-429`) wrapped in all 6 `@nodelinq/async/resilience` strategies + manual `CircuitBreaker` kill-switch + `AsyncLocalStorage` correlation tracking.
4. **Multi-Core Scoring**: `@nodelinq/parallel` (`.asParallel()` + `SharedArrayBuffer` compaction + CSP-safe static ESM modules) and `@nodelinq/parallel/dataflow-workers`.
5. **Storage & Hydration**: SQLite (`node:sqlite`, switchable to Postgres via the same IR) using `@nodelinq/queryable` (`./kysely`, `./drizzle`, dual-dialect SQL compiler) and `asyncFromBatches()` startup hydration.
6. **Live Triage & Ops Desk**: `fromChannelReader` (`@nodelinq/live/channels-bridge`) → B-Tree Top-50 `LiveCollection` (`LiveParam`, `countBy`, `aggregateBy`) → SSE → Solid.js 2.0 + `@nodelinq/grid` (sealed DI pipeline, `StagingOverlay` Undo/Redo, HTTP `207 Multi-Status` partial commits + `rebaseOverBase`, `@nodelinq/grid/fractional`, `@nodelinq/grid/clipboard` with `CWE-1236`).
7. **Static & CLI Bridge**: All 18 ESLint rules (`eslint.config.mjs`) + `@nodelinq/eslint-plugin/browser` in the Rule Guard drawer; opt-in `@nodelinq/core/bridge` and `@nodelinq/async/bridge` strictly isolated to `cli/settlement-report.ts`.

## Commands

```bash
npm install
npm run lint
npm run typecheck
npm test
npm run build
npm start          # http://127.0.0.1:4310
npm run cli:report # Shift settlement report using opt-in ./bridge
```
