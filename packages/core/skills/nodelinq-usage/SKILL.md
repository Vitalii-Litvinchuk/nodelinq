---
name: nodelinq-usage
description: >-
  Write, refactor, and debug shape-preserving LINQ pipelines in Node.js 24+ using
  @nodelinq/core, @nodelinq/async, @nodelinq/parallel, and @nodelinq/eslint-plugin.
  Activate whenever code imports @nodelinq/* or uses the .$ / .asEnumerable() bridge.
---

# Using `@nodelinq/*` Effectively

## 1. Choose the Right Entry Point (App vs Reusable Library)

- **Reusable libraries**: NEVER import `@nodelinq/core/bridge` or `@nodelinq/async/bridge` (global prototype extensions belong solely to the application owner). Use the side-effect-free functions instead:
  ```ts
  import { $ } from '@nodelinq/core';
  import { async$ } from '@nodelinq/async';
  import { parallel$ } from '@nodelinq/parallel';

  const active = $(users).where((u) => u.active).orderBy((u) => u.name).$;
  ```
- **Application entry points**: optionally import `@nodelinq/core/bridge` once at startup (or pass `node --import @nodelinq/core/bridge app.ts`) to unlock `.$` and `.asEnumerable()` on built-in collections.
- **Chaining `.asAsync()` / `.asParallel()` from sync sequences**: import `@nodelinq/async/register` (included automatically by `@nodelinq/async/bridge`) and/or `@nodelinq/parallel/register` once at startup.

## 2. Shape-Preserving `.$` Workflow (Avoid Redundant `.toArray()`)

1. **First `.$` (or `$(src)`)** lifts a collection into a lazy `Seq<T, S>` without copying (`Array` is a live view until lowered).
2. **Intermediate operators** (`where`, `select`, `orderBy`, `distinctBy`, `join`, `leftJoin`, `rightJoin`, `groupBy`, `chunk`) build a flat pipeline executed in a single fused push pass.
3. **Second `.$`** lowers the result back into the **exact source shape `S`** (`Array -> Array`, `string -> string`, `Set -> Set`, `Map -> Map`, `Float64Array -> Float64Array`, `Buffer -> Buffer`, `Iterator -> lazy IteratorObject`).
4. **Cross-shape transitions**:
   - If a projection leaves `Domain<S>` (for example mapping characters of a `string` to `number` code points, or `Map` entries to scalars), call **`.as(Array)`** (lazy shape switch) BEFORE `.select(...)`, or `.to(Set)` to materialize into a different container:
     ```ts
     const codes = $('abc').as(Array).select((c) => c.codePointAt(0)!).$; // number[]
     ```

See [references/shapes-and-policies.md](references/shapes-and-policies.md) for the complete shape domain matrix and nested `groupBy` / `chunk` lowering rules.

## 3. Critical Gotchas to Prevent Bugs

1. **Lossy integer & float `TypedArray` / `Buffer` projections (non-mutating diagnostics)**:
   - Integer shapes (`Int8/16/32Array`, `Uint8/16/32Array`, `Uint8ClampedArray`, `Buffer`) truncate fractions and wrap overflows by default, emitting `NODELINQ_LOSSY_INTEGER` in dev mode and triggering `@nodelinq/lossy-integer-conversion`. State intent explicitly with `.numeric('round' | 'floor' | 'ceil' | 'clamp' | 'truncate' | 'throw')`.
   - Narrow float shapes (`Float16Array`, `Float32Array`) **never** transform data silently; pass `{ strictFloat: 'warn' }` to emit `NODELINQ_LOSSY_FLOAT` on overflow/underflow-to-zero, or `{ strictFloat: 'ignore' }` to acknowledge (checked by `@nodelinq/lossy-float-conversion`).
2. **Safe-integer bounds & `NaN` Policy A (`Math.min` / `Math.max`)**:
   - `Linq.range(start, count)`, `Linq.repeat(value, count)`, and `.chunk(size)` throw `RangeError` on non-safe-integer or overflowing inputs.
   - `min()` / `max()` return `NaN` if **any** element is `NaN` (order-independent); `minBy()` / `maxBy()` without a custom comparer return the first item with a `NaN` key. `orderBy()` sorts `null < undefined < values < NaN` stably.
3. **Single-use `Iterator` / `AsyncIterator`**:
   - Lowering an `Iterator` via `.$` returns a **lazy** iterator (no eager buffering). Iterating a single-use iterator sequence twice throws `SequenceConsumedError`; materialize with `.to(Array)` when multiple passes are required.
4. **No lexical closures in `@nodelinq/parallel`**:
   - `worker_threads` execute in isolated V8 heaps. Never reference outer variables or pass native/bound functions (`Boolean`, `fn.bind(...)`) to `parallel$`. Pass external parameters explicitly through `env`:
     ```ts
     const out = await parallel$(float64Data, {
       degreeOfParallelism: 4,
       env: { threshold: 10, scale: 2.5 },
     })
       .where((x, env) => x > env.threshold)
       .select((x, env) => x * env.scale).$;
     ```
   - Only use `@nodelinq/parallel` for CPU-intensive work on collections above `minElementsThreshold` (default `10_000`).
5. **Direct batch ingestion, bounded concurrency & stream cleanup in `@nodelinq/async`**:
   - For cursor APIs that already yield batch arrays (such as `postgres.js .cursor(1000)`), use **`asyncFromBatches(cursor, { cleanup })`** instead of flattening rows through an `async function*` generator.
   - Pass `{ concurrency: 8 }` to `.select()` / `.where()` for I/O fan-out instead of `Promise.all`, and use `withSignal(signal)` or `await using seq = async$(readable)` so underlying `Readable` streams are destroyed cleanly on early exit.
