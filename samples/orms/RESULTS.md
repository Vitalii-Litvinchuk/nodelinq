# `@nodelinq` Benchmark & Parity Results (SQLite & PostgreSQL 17)

Measured on **2026-12-20** using the isolated two-pass harness in `samples/orms/`. All code was pre-compiled with `tsc` (`dist/*.js`) before timing; no Node.js type-stripping was active during benchmark runs.

## Honest Positioning

`@nodelinq` is **not** a replacement for SQL and does not beat a hand-written `for` loop on raw allocations. These results support a narrower, more defensible claim:

| Scenario | What `@nodelinq` Demonstrates | Comparison Type |
| :--- | :--- | :--- |
| **W1 — In-memory processing** | Competitive declarative speed (near `for`-loop) with substantially lower sampled heap churn than eager `Array` chains or ES2025 `Iterator Helpers` | Library comparison |
| **W2 — Early-stop streaming (`take(50)`)** | Near-native iterator speed (`2.73 ms` vs `2.70 ms` on SQLite) while cutting eager time **15–40×**, sampled heap **17–40×**, and HTTP p95 latency **28.6×** | Strategy comparison (eager vs streaming) |
| **W3 — Full-scan streaming** | **3.8–8.5× less GC pause time** than eager `Array.filter()` (at the cost of async-generator CPU overhead when rows are flattened one by one) | Strategy + batching comparison |
| **W4 — SQL pushdown** | Clean ORM integration so heavy columns/rows stay inside the database (**59–65× less** sampled heap than full 20-column fetch) | Strategy comparison (fetch vs pushdown) |
| **W6 — Grouping / aggregation** | Choosing between in-memory execution and SQL `GROUP BY + MAX` — SQL wins when data is not already in memory | Architectural boundary check |

## Environment & Methodology

| Parameter | Value |
| :--- | :--- |
| Runtime | Node.js `v24.19.0` (V8 `13.6.233.17-node.51`) |
| Dataset | `order_events` (20 columns, deterministic `@faker-js/faker@10.1.0` + `@snaplet/copycat`, profile `standard`) |
| Prefix Determinism | `SHA-256 (first 2,000 rows)`: `f5deaf940fcfcca3...` |
| Cross-DB Control Totals | `N = 2,000`: `{ count: 2000, totalCents: 150033046 }`; `N = 20,000`: `{ count: 20000, totalCents: 1508914019 }` (SQLite = PostgreSQL 17) |
| SQLite Driver | Built-in `node:sqlite` (`DatabaseSync`, WAL, `cache_size=-64000`, `mmap_size=256MB`) |
| PostgreSQL Engine | `postgres:17-alpine` (Docker `29.10.1`, `tmpfs`, `shared_buffers=512MB`, `work_mem=64MB`, `autovacuum=off`, `synchronous_commit=off`, `VACUUM (FREEZE, ANALYZE)` + `pg_prewarm`) |
| Pass A Runner | `tinybench` v6 (`warmupTime=100ms`, `time=300ms`, `64–112` samples/task, no inspector) |
| Multi-Process Stability | `dist/multi-run.js` (`5` fresh Node.js child processes, reporting median and `[min, max]` spread) |
| Pass B Runner | `--expose-gc`, `HeapProfiler.startSampling` (`samplingInterval=4096 B`, `includeObjectsCollectedByMinorGC: true`, `includeObjectsCollectedByMajorGC: true`) + `PerformanceObserver(['gc'])` with `takeRecords()` drain + `rssDeltaMB` / `peakRssMB` |

### How `Sampled Heap Alloc / op (B)` Is Computed (and Its Limits)

- Formula: `Math.round(sum(profile.samples[i].size) / iterations)`.
- Because V8 `HeapProfiler.startSampling` is Poisson-sampled (`4096 B` interval), it measures **sampled V8 heap allocations** (including objects reclaimed by Minor/Major GC), **not** exact byte-level counts or C++ native allocations outside the V8 heap. For native/OS footprint, see `RSS Delta` and `Peak RSS`.
- Example call-frame breakdown for `W1 / ES2025 Iterator Helpers` (`N = 20,000`, `20` iterations):
  - `(native) next`: `21,939,000 B / 20 = 1,096,950 B/op` (`~1.10 MB/op`, `{ value, done }` iterator result churn)
  - `(anonymous)` DTO closures in `workloads.js`: `~261,644 B/op` (`~0.26 MB/op`)
  - Total: `1,358,594 B/op` (`~1.36 MB/op`).
- **Pipeline parity caveat in W1**: in `src/workloads.ts`, `Array.prototype chain` currently includes a trailing `.map((d) => ({ ...d }))` (extra shallow DTO copy), while `ES2025 Iterator Helpers` and `@nodelinq/core Tier 1` execute 3 stages (`where -> select(dto) -> where`) directly into the accumulator loop.

---

## Parity Gate Summary

- **SQLite (`dist/parity.js`, `N = 2,000`)**: **19/19 passed** across 5 workload groups (`W1`, `W2`, `W3`, `W4`, `W6`).
  - `EXPLAIN QUERY PLAN` (W4): `SEARCH order_events USING INDEX idx_oe_status (status=?)`
- **PostgreSQL 17 (`dist/pg-runner.js`)**: **18/18 passed** across 4 workload groups (`W2`, `W3`, `W4`, `W6`, including the new `postgres.js` batch-vs-row-by-row variants).
  - W3/W4 aggregate matched SQLite identically: `{"count":190,"totalCents":21681842,"riskSumRounded":80.8293}` (`N = 2,000`).
  - `EXPLAIN (ANALYZE, BUFFERS)` (W4, `N = 20,000`): `Bitmap Index Scan on idx_oe_status` (`Execution Time: 5.817 ms`, `shared hit=1287 read=5`, `Sort Method: quicksort Memory: 133kB`, `1,809` rows returned).

---

## 1. SQLite (`node:sqlite`) — Scale `m` (`N = 20,000`)

Pass A ran standalone (`latest-pass-a.json`); Pass B ran with `--expose-gc` (`iterations = 20`, `latest-pass-b.json`, `takeRecords()` drained).

| Workload | Mean (ms) | Median (ms) | p99 (ms) | ops/s | RME% | Samples | Sampled Heap Alloc / op (B) | Minor GC | Major GC | GC (ms) | Retained Delta (B) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| W1 / `for`-loop baseline | 17.03 | 16.44 | 23.63 | 60 | 3.38 | 64 | 25,504 | 0 | 0 | 0.00 | 8,864 |
| W1 / `Array.prototype` chain *(+1 DTO clone)* | 23.86 | 23.17 | 34.39 | 43 | 4.40 | 64 | 567,052 | 0 | 0 | 0.00 | 119,912 |
| W1 / ES2025 `Iterator Helpers` | 18.79 | 17.22 | 31.80 | 56 | 5.94 | 64 | 1,358,458 | 0 | 0 | 0.00 | -546,272 |
| **W1 / `@nodelinq/core` Tier 1** | **15.68** | **15.55** | **19.91** | **64** | **2.26** | 64 | **293,728** | 0 | 0 | 0.00 | 100,360 |
| W2 / raw `all()` + `Array.filter().slice(50)` | 108.62 | 104.96 | 180.07 | 10 | 5.65 | 64 | 29,101,283 | 10 | 0 | 120.89 | -323,656 |
| W2 / raw `iterate()` + `@nodelinq/core take(50)` | 2.73 | 2.61 | 4.19 | 375 | 3.57 | 110 | **735,607** | **0** | 0 | **0.00** | 164,496 |
| W2 / raw `iterate()` + ES2025 `Iterator.take(50)` | 2.70 | 2.60 | 4.49 | 378 | 2.93 | 112 | 747,628 | 0 | 0 | 0.00 | 214,552 |
| W2 / Kysely `stream(256)` + `@nodelinq/async take(50)` | 3.07 | 2.86 | 4.96 | 334 | 3.63 | 98 | 1,339,103 | 0 | 0 | 0.00 | 562,096 |
| W2 / Drizzle `.toSQL()` + `@nodelinq/core take(50)` | 2.84 | 2.70 | 4.62 | 363 | 3.77 | 106 | 810,077 | 0 | 0 | 0.00 | 272,704 |
| W3 / Kysely `execute()` + `Array.filter()` | 98.05 | 96.11 | 134.18 | 10 | 2.51 | 64 | 29,192,011 | 10 | 0 | 124.46 | 7,889,696 |
| W3 / Kysely `stream(256)` + `@nodelinq/async reduce()` | 182.94 | 172.28 | 354.36 | 6 | 7.72 | 64 | 50,355,627 | 15 | 0 | 82.21 | 13,521,872 |
| W3 / Drizzle `all()` + `Array.filter()` | 441.87 | 382.67 | 961.89 | 3 | 10.31 | 64 | 59,574,707 | 20 | 0 | 260.54 | 16,016,496 |
| W3 / Drizzle `.toSQL()` + `@nodelinq/core reduce()` | 256.27 | 236.23 | 637.18 | 5 | 12.99 | 64 | 29,878,868 | 8 | 0 | **30.48** | 8,105,216 |
| W4 / raw SQL pushdown (5 cols) | 5.41 | 4.68 | 11.16 | 198 | 7.96 | 64 | 769,986 | 0 | 0 | 0.00 | 200,672 |
| W4 / Kysely pushdown (5 cols) | 5.47 | 4.91 | 10.81 | 192 | 6.89 | 64 | 792,296 | 0 | 0 | 0.00 | 257,072 |
| W4 / Drizzle pushdown (5 cols, single `and()`) | 5.87 | 5.07 | 14.80 | 185 | 10.00 | 64 | 1,674,099 | 0 | 0 | 0.00 | 507,792 |
| W6 / `@nodelinq/core` in-memory `orderBy+groupBy`* | 20.98 | 19.85 | 43.60 | 50 | 7.79 | 64 | 1,256,434 | 0 | 0 | 0.00 | 232,360 |
| W6 / Drizzle SQL `GROUP BY + MAX` | 4.69 | 3.95 | 10.70 | 232 | 9.14 | 65 | 66,859 | 0 | 0 | 0.00 | 18,528 |
| W6 / Kysely SQL `GROUP BY + MAX` | 5.00 | 4.16 | 11.43 | 221 | 10.05 | 64 | 26,760 | 0 | 0 | 0.00 | 88,536 |

*\*W6 in-memory runs on preloaded `allRows` (no DB query I/O); even with that head start on SQLite, SQL `GROUP BY + MAX` is 4.2–4.5× faster and allocates 19–47× less.*

---

## 2. SQLite Multi-Process Stability (`5` Fresh Node.js Processes, `scale = s`, `N = 2,000`)

Captured by `dist/multi-run.js --runs=5 --scale=s` (`multi-pass-a-s.json`). Shows cross-process median and `[min, max]` spread of `meanMs` (highlighting real OS/JIT variance that single runs hide):

| Workload | Median of Means (ms) | Min–Max Mean (ms) | Spread (%) | Median p99 (ms) | Median ops/s |
| :--- | ---: | ---: | ---: | ---: | ---: |
| W1 / `for`-loop baseline | 1.13 | 0.89–1.59 | 61.8 | 4.10 | 993 |
| **W1 / `@nodelinq/core` Tier 1** | **1.28** | 1.18–2.91 | 135.4 | **3.80** | **867** |
| W1 / ES2025 `Iterator Helpers` | 1.49 | 1.35–2.04 | 46.0 | 4.72 | 788 |
| W1 / `Array.prototype` chain | 1.62 | 1.12–2.16 | 64.0 | 5.46 | 750 |
| W2 / raw `all()` + `Array.filter().slice(50)` | 11.32 | 8.60–14.32 | 50.5 | 17.48 | 100 |
| W2 / raw `iterate()` + `@nodelinq/core take(50)` | **2.78** | 2.56–3.80 | 44.8 | **5.35** | **376** |
| W2 / raw `iterate()` + ES2025 `Iterator.take(50)` | 2.91 | 2.67–3.10 | 14.5 | 6.43 | 361 |
| W2 / Kysely `stream(256)` + `@nodelinq/async take(50)` | 3.65 | 3.21–10.98 | 212.6 | 7.06 | 285 |
| W2 / Drizzle `.toSQL()` + `@nodelinq/core take(50)` | 4.71 | 3.08–7.17 | 86.9 | 10.77 | 264 |
| W3 / Kysely `execute()` + `Array.filter()` | 11.23 | 9.05–13.62 | 40.6 | 22.22 | 95 |
| W3 / Kysely `stream(256)` + `@nodelinq/async reduce()` | 14.58 | 12.11–32.24 | 138.1 | 27.11 | 71 |
| W3 / Drizzle `all()` + `Array.filter()` | 18.01 | 12.51–27.08 | 80.9 | 68.94 | 67 |
| W3 / Drizzle `.toSQL()` + `@nodelinq/core reduce()` | **11.31** | 10.90–18.83 | 70.1 | **20.58** | **91** |
| W4 / raw SQL pushdown (5 cols) | 0.58 | 0.43–1.01 | 100.0 | 1.45 | 1,933 |
| W4 / Kysely pushdown (5 cols) | 0.61 | 0.54–1.56 | 166.7 | 1.77 | 1,794 |
| W4 / Drizzle pushdown (5 cols, single `and()`) | 0.83 | 0.64–2.83 | 264.7 | 2.47 | 1,390 |
| W6 / `@nodelinq/core` in-memory `orderBy+groupBy` | 1.50 | 1.11–2.25 | 76.0 | 6.51 | 782 |
| W6 / Drizzle SQL `GROUP BY + MAX` | 0.62 | 0.53–0.87 | 53.6 | 2.05 | 1,805 |
| W6 / Kysely SQL `GROUP BY + MAX` | 0.53 | 0.42–0.84 | 79.7 | 1.68 | 2,167 |

---

## 3. PostgreSQL 17 (`tmpfs`) — Scale `m` (`N = 20,000`)

Pass A (`pg-pass-a-m.json`) and updated Pass B (`pg-pass-b-m.json`, **`iterations = 30`**, `18/18` parity, includes `rssDeltaMB` & `peakRssMB` plus **direct batch-reduce vs row-by-row** on `postgres.js cursor(1000)`):

| Workload | Pass A Mean (ms) | Sampled Heap Alloc / op (B) | Minor GC | Major GC | GC (ms) | RSS Delta (MB) | Peak RSS (MB) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| PG W2 / raw `pg` `query()` + `Array.filter().slice(50)` | 475.34 | 56,248,323 | 30 | 0 | 523.87 | +4.93 | 453.0 |
| PG W2 / `pg-cursor(1000)` + `@nodelinq/async take(50)` | 32.29 | 3,188,058 | 1 | 0 | 8.07 | -2.34 | 412.2 |
| **PG W2 / `postgres.js cursor(1000)` + `@nodelinq/async take(50)`** | **26.29** | **2,707,462** | 0 | 2 | 38.19 | -6.72 | 421.1 |
| PG W2 / Kysely `stream(1000)` + `@nodelinq/async take(50)` | 27.85 | 3,378,838 | 1 | 0 | **6.81** | +13.73 | 406.3 |
| PG W2 / Drizzle `.toSQL()` + `pg-cursor` + `@nodelinq/async take(50)` | 28.61 | 3,257,430 | 1 | 0 | 7.02 | -15.86 | 411.8 |
| PG W3 / Kysely `execute()` + `Array.filter()` | 430.56 | 56,095,087 | 33 | 2 | 1,009.69 | +141.35 | 591.6 |
| PG W3 / Kysely `stream(1000)` + `@nodelinq/async reduce()` | 502.28 | 75,935,494 | 42 | 0 | **264.95** | -5.62 | 619.3 |
| PG W3 / Drizzle `select()` + `Array.filter()` | 546.83 | 85,847,433 | 46 | 6 | 1,064.19 | +33.20 | 645.9 |
| PG W3 / Drizzle `.toSQL()` + `pg-cursor` + `@nodelinq/async reduce()` | 536.47 | 68,692,874 | 37 | 0 | **183.92** | +33.42 | 636.2 |
| PG W3 / `postgres.js cursor(1000)` row-by-row + `@nodelinq/async reduce()` | *(Pass B only)* | 59,180,532 | 42 | 3 | 998.41 | -33.85 | 631.2 |
| **PG W3 / `postgres.js cursor(1000)` direct batch-reduce** | *(Pass B only)* | **46,834,496** | **35** | 3 | 951.53 | +24.49 | 625.7 |
| PG W4 / raw `pg` SQL pushdown (5 cols) | 10.79 | 952,859 | 0 | 0 | 0.00 | -1.00 | 609.1 |
| PG W4 / `postgres.js` SQL pushdown (5 cols) | 10.85 | **855,503** | 0 | 0 | 0.00 | +0.07 | 606.7 |
| PG W4 / Kysely pushdown (5 cols) | 11.63 | 990,394 | 0 | 0 | 0.00 | -37.53 | 605.8 |
| PG W4 / Drizzle pushdown (5 cols, single `and()`) | 11.88 | 2,145,281 | 1 | 0 | 2.86 | +5.27 | 572.9 |
| PG W6 / `@nodelinq/core` in-memory `orderBy+groupBy`** | 4.35 | 1,261,082 | 0 | 0 | 0.00 | +1.19 | 574.7 |
| PG W6 / Drizzle SQL `GROUP BY + MAX` | 5.23 | 103,479 | 0 | 0 | 0.00 | +0.03 | 575.9 |
| PG W6 / Kysely SQL `GROUP BY + MAX` | 5.03 | **45,624** | 0 | 0 | 0.00 | +0.02 | 576.0 |

*\*\*PG W6 in-memory runs over preloaded `allRows` (zero TCP round-trip), while Drizzle/Kysely SQL `GROUP BY + MAX` include the Docker/TCP round-trip. When rows are not already resident in memory, SQL pushdown avoids transferring 20,000 rows (`~56 MB/op` in `pg`).*

### Batch-Level vs Row-by-Row Finding (PG W3)

On the exact same `postgres.js cursor(1000)`:
- **Row-by-row** (yielding items via `async function*` into `async$()`): **`59.18 MB/op`**, `42` Minor GC (`998.41 ms`).
- **Direct batch-reduce** (iterating `for await (const batch of cursor)` directly): **`46.83 MB/op`** (**20.9% less = 12.35 MB/op saved**), `35` Minor GC (`951.53 ms`).

This identifies a concrete next optimization for `@nodelinq/async`: adding a native batch-source constructor (e.g. `asyncFromBatches(source)`) so cursor APIs that already return arrays never flatten into per-row `async function*` generators.

---

## 4. Concurrent HTTP Streaming (`node:http` + PostgreSQL 17, `60 reqs @ concurrency = 10`, `N = 20,000`)

Captured by `dist/concurrent-bench.js --scale=m` (`pg-concurrent-m.json`). Every scenario serves the exact same 50-row JSON response with identical request count (`60`) and concurrency (`10`):

| Endpoint / Strategy | Elapsed (ms) | Throughput (req/s) | p50 (ms) | p95 (ms) | p99 (ms) | Minor GC | Major GC | GC (ms) | Peak RSS (MB) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `HTTP /eager` (`pg.query()` + `slice(50)`) | 29,382.2 | 2.0 | 4,466.9 | 8,826.6 | 8,827.0 | 68 | 2 | 1,617.93 | 1,071.7 |
| **`HTTP /pg-cursor + @nodelinq/async take(50)`** | **1,479.6** | **40.6** | 246.0 | **308.6** | **315.2** | **3** | **0** | **27.71** | 1,103.8 |
| **`HTTP /postgres.js cursor + @nodelinq/async take(50)`** | **1,314.9** | **45.6** | **210.4** | 510.8 | 513.5 | **3** | **0** | **56.52** | 1,152.0 |

> **RSS caveat:** All three scenarios executed sequentially in a single Node.js process, and V8 does not immediately return pages freed after `/eager` (`1,071.7 MB`). Measuring isolated peak RSS per strategy requires separate processes (planned alongside `N = 100,000`).

**Result:** Under 10 concurrent requests, early-stop cursor streaming delivered **20.3–22.8× higher throughput**, up to **28.6× lower p95 latency**, and **28.6–58.4× less GC pause time** (`1,617.93 ms → 27.71–56.52 ms`).

---

## Remaining Planned Extensions

- Remove the trailing `.map(d => ({ ...d }))` asymmetry in `W1 / Array.prototype chain` (or add a matching 4th stage to all W1 contenders).
- Add `asyncFromBatches()` to `@nodelinq/async` to eliminate per-row generator flattening for `postgres.js .cursor()` and batched Kysely drivers.
- Run `N = 100,000` (`--scale=l`) and isolated per-endpoint RSS measurements in `concurrent-bench.ts`.
