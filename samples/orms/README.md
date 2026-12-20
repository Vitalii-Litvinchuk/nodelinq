# `@nodelinq` ORM Benchmark & Parity Harness (`samples/orms`)

An isolated test and two-pass benchmark harness comparing **`@nodelinq/core`** (Tier 1) and **`@nodelinq/async`** (Tier 2) against raw database drivers, imperative `for` loops, eager `Array.prototype` chains, native ES2025 `Iterator Helpers`, **Kysely**, and **Drizzle ORM**.

This package lives outside the root `workspaces: ["packages/*"]` so ORM dependencies never pollute published `@nodelinq/*` packages.

## Key Design Principles

- **Pre-compiled ESM execution**: every run compiles TypeScript via `tsc` to `dist/*.js` first, avoiding Node.js type-stripping overhead during timing runs.
- **Zero native binary builds on SQLite**: runs directly on Node.js 24 built-in `node:sqlite` (`DatabaseSync`), paired with a minimal in-repo Kysely dialect (`src/orm-kysely.ts`) and `drizzle-orm/sqlite-proxy` (`src/orm-drizzle.ts`).
- **Deterministic 20-column dataset**: generates `order_events` (`s = 2,000`, `m = 20,000`, `l = 100,000` rows, `standard` or `toast` payload profiles) using `@faker-js/faker@10.1.0` (fixed seed + `setDefaultRefDate`) and stateless `@snaplet/copycat`, verified by SHA-256 prefix digest.
- **Strict parity gate**: `dist/parity.js` verifies exact output equivalence across all 19 workloads (W1, W2, W3, W4, W6) and inspects `EXPLAIN QUERY PLAN` for index usage before trusting any benchmark number.
- **Two-Pass Telemetry Protocol**:
  - **Pass A (`dist/bench-runner.js`)**: clean timing via `tinybench` v6 (`mean`, `median`, `p75`, `p99`, `ops/sec`, `RME%`, sample count) with no inspector attached.
  - **Pass B (`dist/alloc-runner.js`, requires `--expose-gc`)**: samples **all** short-lived and long-lived allocations via `node:inspector/promises` `HeapProfiler.startSampling` (`samplingInterval = 4096`, `includeObjectsCollectedByMinorGC: true`, `includeObjectsCollectedByMajorGC: true`), plus `v8.getHeapStatistics()`, `process.memoryUsage()`, and top call-frame attribution.

## Workloads

| Group | Purpose | What is compared |
| :--- | :--- | :--- |
| **W1** | Pure in-memory pipeline (`filter -> map -> filter -> reduce`) | `for` loop, `Array.prototype`, ES2025 `Iterator Helpers`, `@nodelinq/core` Tier 1 |
| **W2** | Early-stop top-N (`take(50)`) from SQLite | `raw all() + Array.slice`, `raw iterate() + @nodelinq/core`, `raw iterate() + ES2025 Iterator`, `Kysely stream() + @nodelinq/async`, `Drizzle .toSQL() + @nodelinq/core` |
| **W3** | Full 20-column scan + filter/map/reduce | `Kysely execute() + Array`, `Kysely stream() + @nodelinq/async`, `Drizzle all() + Array`, `Drizzle .toSQL() + @nodelinq/core` |
| **W4** | SQL pushdown (5-column projection + indexed `WHERE`) | Raw SQL, Kysely, Drizzle |
| **W6** | Falsification (`orderBy + groupBy + max`) | `@nodelinq/core` in-memory vs SQL `GROUP BY + MAX` in Drizzle and Kysely |

## Quick Start (SQLite, Local)

```bash
cd samples/orms
npm install

# 1. Verify dataset determinism, SQLite seeding, EXPLAIN QUERY PLAN, and 19-workload parity
npm run parity

# 2. Pass A: clean timing (scale: s=2000 | m=20000 | l=100000, profile: standard | toast)
npm run bench -- --scale=m

# 3. Pass B: allocation profiling (runs with --expose-gc and V8 HeapProfiler sampling)
npm run bench:alloc -- --scale=m
```

Reports are written to `reports/latest-pass-a.json` and `reports/latest-pass-b.json` (git-ignored).

> **Full measured tables (both SQLite and PostgreSQL 17, including Minor/Major GC pauses and `EXPLAIN (ANALYZE, BUFFERS)`) are saved in [RESULTS.md](./RESULTS.md).**

## Optional PostgreSQL Track

`docker-compose.yml` configures PostgreSQL 17 on `tmpfs` (port `54329`) with `shared_buffers=512MB`, `work_mem=64MB`, `autovacuum=off`, and `synchronous_commit=off`. `src/pg-db.ts` implements batched `UNNEST` seeding (5,000 rows/batch, 20 parameters), `pg-cursor` streaming, and `VACUUM (FREEZE, ANALYZE)`.

```bash
docker compose up -d --wait
npm run pg:parity -- --scale=m
npm run pg:bench -- --scale=m
npm run pg:alloc -- --scale=m -- --iterations=30
npm run pg:concurrent -- --scale=m
```

Additional stability runner for SQLite across isolated Node.js processes:

```bash
npm run bench:multi -- --runs=5 --scale=s
```

## Measured Results

Environment: **Node.js `v24.19.0`**, **V8 `13.6.233.17-node.51`**, profile `standard`. All 19 parity checks passed (`prefix sha256: f5deaf940fcfcca3...`, `W4 EXPLAIN QUERY PLAN: SEARCH order_events USING INDEX idx_oe_status (status=?)`).

### Scale `m` (`N = 20,000` rows)

Pass A (`tinybench` v6, `warmupTime = 100ms`, `time = 300ms`, `64–112` samples/task) and Pass B (`iterations = 20`, `samplingInterval = 4096 B`):

| Workload | Mean (ms) | Median (ms) | p99 (ms) | ops/s | RME% | Alloc / op (B) | Retained Delta (B) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| W1 / `for`-loop baseline | 17.03 | 16.44 | 23.63 | 60 | 3.38 | 27,959 | 5,904 |
| W1 / `Array.prototype` chain | 23.86 | 23.17 | 34.39 | 43 | 4.40 | 570,934 | 120,360 |
| W1 / ES2025 `Iterator Helpers` | 18.79 | 17.22 | 31.80 | 56 | 5.94 | 1,358,594 | -543,384 |
| **W1 / `@nodelinq/core` Tier 1** | **15.68** | **15.55** | **19.91** | **64** | **2.26** | **296,086** | 112,656 |
| W2 / raw `all()` + `Array.filter().slice(50)` | 108.62 | 104.96 | 180.07 | 10 | 5.65 | 29,190,924 | -372,800 |
| W2 / raw `iterate()` + `@nodelinq/core take(50)` | 2.73 | 2.61 | 4.19 | 375 | 3.57 | **753,748** | 178,736 |
| W2 / raw `iterate()` + ES2025 `Iterator.take(50)` | 2.70 | 2.60 | 4.49 | 378 | 2.93 | 760,018 | 216,336 |
| W2 / Kysely `stream()` + `@nodelinq/async take(50)` | 3.07 | 2.86 | 4.96 | 334 | 3.63 | 1,358,404 | 523,080 |
| W2 / Drizzle `.toSQL()` + `@nodelinq/core take(50)` | 2.84 | 2.70 | 4.62 | 363 | 3.77 | 825,288 | 319,496 |
| W3 / Kysely `execute()` + `Array.filter()` | 98.05 | 96.11 | 134.18 | 10 | 2.51 | 29,150,665 | 7,784,512 |
| W3 / Kysely `stream()` + `@nodelinq/async reduce()` | 182.94 | 172.28 | 354.36 | 6 | 7.72 | 50,378,276 | 13,436,312 |
| W3 / Drizzle `all()` + `Array.filter()` | 441.87 | 382.67 | 961.89 | 3 | 10.31 | 59,717,731 | 15,967,256 |
| W3 / Drizzle `.toSQL()` + `@nodelinq/core reduce()` | 256.27 | 236.23 | 637.18 | 5 | 12.99 | 29,929,095 | 8,073,224 |
| W4 / raw SQL pushdown (5 cols) | 5.41 | 4.68 | 11.16 | 198 | 7.96 | 800,440 | 206,904 |
| W4 / Kysely pushdown (5 cols) | 5.47 | 4.91 | 10.81 | 192 | 6.89 | 789,537 | 251,856 |
| W4 / Drizzle pushdown (5 cols, single `and()`) | 5.87 | 5.07 | 14.80 | 185 | 10.00 | 1,649,165 | 455,720 |
| W6 / `@nodelinq/core` in-memory `orderBy+groupBy` | 20.98 | 19.85 | 43.60 | 50 | 7.79 | 1,248,176 | 239,520 |
| W6 / Drizzle SQL `GROUP BY + MAX` | 4.69 | 3.95 | 10.70 | 232 | 9.14 | 76,244 | 30,584 |
| W6 / Kysely SQL `GROUP BY + MAX` | 5.00 | 4.16 | 11.43 | 221 | 10.05 | 32,696 | 97,744 |

### Scale `s` (`N = 2,000` rows)

Pass A and Pass B (`iterations = 40`):

| Workload | Mean (ms) | ops/s | Alloc / op (B) |
| :--- | ---: | ---: | ---: |
| W1 / `for`-loop baseline | 0.84 | 1,235 | 3,337 |
| W1 / `Array.prototype` chain | 1.13 | 936 | 64,769 |
| W1 / ES2025 `Iterator Helpers` | 1.24 | 845 | 142,848 |
| **W1 / `@nodelinq/core` Tier 1** | **1.16** | **897** | **40,937** |
| W2 / raw `all()` + `Array.filter().slice(50)` | 7.96 | 126 | 2,914,291 |
| W2 / raw `iterate()` + `@nodelinq/core take(50)` | 3.53 | 319 | 738,133 |
| W2 / raw `iterate()` + ES2025 `Iterator.take(50)` | 4.02 | 260 | 739,551 |
| W2 / Kysely `stream()` + `@nodelinq/async take(50)` | 7.14 | 164 | 1,327,274 |
| W2 / Drizzle `.toSQL()` + `@nodelinq/core take(50)` | 5.41 | 199 | 815,033 |
| W3 / Kysely `execute()` + `Array.filter()` | 14.77 | 71 | 2,915,881 |
| W3 / Kysely `stream()` + `@nodelinq/async reduce()` | 14.89 | 69 | 5,034,565 |
| W3 / Drizzle `all()` + `Array.filter()` | 12.12 | 83 | 6,076,522 |
| W3 / Drizzle `.toSQL()` + `@nodelinq/core reduce()` | 10.81 | 93 | 3,057,323 |
| W4 / raw SQL pushdown (5 cols) | 0.43 | 2,416 | 81,858 |
| W4 / Kysely pushdown (5 cols) | 0.56 | 1,859 | 98,330 |
| W4 / Drizzle pushdown (5 cols, single `and()`) | 0.73 | 1,444 | 221,452 |
| W6 / `@nodelinq/core` in-memory `orderBy+groupBy` | 1.25 | 836 | 164,155 |
| W6 / Drizzle SQL `GROUP BY + MAX` | 0.47 | 2,219 | 73,536 |
| W6 / Kysely SQL `GROUP BY + MAX` | 0.42 | 2,472 | 31,311 |

## Honest Findings

1. **In-memory pipeline wins (W1, N = 20,000)**: `@nodelinq/core` allocated **48% less** than `Array.prototype` (296 KB vs 571 KB/op) and **4.6× less** than native ES2025 `Iterator Helpers` (296 KB vs 1.36 MB/op, where `(native) next` accounted for 21.9 MB across 20 runs). Latency was **1.52× faster** than `Array.prototype` and **1.20× faster** than ES2025 `Iterator Helpers`.
2. **Early-stop wins dramatically (W2, N = 20,000)**: streaming with `take(50)` cut runtime from **108.6 ms → 2.7–3.1 ms (35–40× faster)** and allocations from **29.2 MB → 0.75–1.36 MB/op (21–39× less)**.
3. **Full-scan async overhead is real (W3)**: `Drizzle .toSQL() + @nodelinq/core reduce()` halved allocations and ran **1.72× faster** than `Drizzle all() + Array.filter()`. By contrast, although `batchSize = 256` (SQLite) / `1000` (PG) is passed to `Kysely stream()`, Kysely's public `.stream()` yields rows individually through an `async function*`, adding per-row Promise/generator churn on full scans (while still cutting GC pause time 3.5× on PostgreSQL).
4. **SQL pushdown still dominates blocking ops (W4, W6)**: for 5-column indexed reads and `GROUP BY + MAX`, SQLite pushdown was **4.2–4.5× faster** and allocated **16–38× less** than in-memory `orderBy + groupBy`.
5. **Naive `heapUsed` delta is misleading**: `W2 / raw all()` reported `retainedDeltaB = -372,800 B` while actually allocating **29.2 MB/op**, confirming why `HeapProfiler.startSampling` with `includeObjectsCollectedByMinorGC: true` is required.

## Known Caveats & Next Extensions

- `gcObserver.takeRecords()` is now drained before `disconnect()` in `src/telemetry.ts`; see [RESULTS.md](./RESULTS.md) for updated Minor/Major GC pause counts for both SQLite and PostgreSQL 17.
- `npm install` inside `samples/orms` reported transitive advisories (`3 vulnerabilities: 1 moderate, 2 high`) and deprecated `uuid@9.0.1` from isolated sample dependencies (zero impact on `@nodelinq/core` or `@nodelinq/async`, which have zero external ORM deps).
- Planned future additions: `@nodelinq/queryable` (Tier 3 IR pushdown), batch-level streaming wrappers for Kysely/Drizzle, and optional adapters for Prisma v7, MikroORM v7, TypeORM v1.1, and `better-sqlite3`.
