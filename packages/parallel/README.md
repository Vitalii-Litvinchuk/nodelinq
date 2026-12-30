# @nodelinq/parallel

[![npm version](https://img.shields.io/npm/v/@nodelinq/parallel?style=flat-square)](https://www.npmjs.com/package/@nodelinq/parallel)
[![npm downloads](https://img.shields.io/npm/dm/@nodelinq/parallel?style=flat-square)](https://www.npmjs.com/package/@nodelinq/parallel)
[![install size](https://packagephobia.com/badge?p=@nodelinq/parallel)](https://packagephobia.com/result?p=@nodelinq/parallel)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](https://github.com/Vitalii-Litvinchuk/nodelinq/blob/main/LICENSE)

Multi-core `where` / `select` / `aggregate` pipelines on Node.js `worker_threads` using static ESM worker files (zero `eval: true`), `SharedArrayBuffer` 2-pass compaction for TypedArrays, explicit `env`, and CSP-safe static module stages. Built on [`@nodelinq/core`](https://www.npmjs.com/package/@nodelinq/core).

## Usage

```ts
import { parallel$ } from '@nodelinq/parallel';
// Opt into `.asParallel()` chaining on `@nodelinq/core` sequences:
// import '@nodelinq/parallel/register';

const scored = await parallel$(metrics, {
  degreeOfParallelism: 4,
  env: { weight: 0.85, threshold: 120 },
})
  .where((x, env) => x * env.weight > env.threshold)
  .select((x, env) => Math.log1p(x * env.weight)).$;
```

### CSP-Safe Worker Execution (Zero `new Function`)

In environments with `--disallow-code-generation-from-strings`, import pure functions from a static ESM module so workers never invoke `new Function()`:

```ts
const opsUrl = new URL('./worker-ops.js', import.meta.url);
const out = await parallel$(bigFloatArray, { env: { min: 10, scale: 2 } })
  .whereModule(opsUrl, 'aboveMin')
  .selectModule(opsUrl, 'scaleValue').$;
```

## Autonomous Subpath Primitives (Tree-Shakeable)

- **`@nodelinq/parallel/search-simd`**: `createSimdByteSearchValues` — WebAssembly SIMD (`v128`) byte search matching `SearchValuesLike` (with `browser` / `node` support).
- **`@nodelinq/parallel/dataflow-workers`**: `createWorkerTransformBlock` and `createWorkerActionBlock` — static ESM `worker_threads` Dataflow blocks (zero `eval` / `new Function`) that link directly with `@nodelinq/async/dataflow`.

```ts
import { createSimdByteSearchValues } from '@nodelinq/parallel/search-simd';
import { createWorkerTransformBlock } from '@nodelinq/parallel/dataflow-workers';
```

## Notes & Scope

- **Supported parallel operators**: `where`, `select`, `aggregate` (plus `whereModule`, `selectModule`, `aggregateModule`). Full relational operators (`join`, `groupBy`) stay in `@nodelinq/core` / SQL.
- **Explicit `env` semantics**: worker callbacks cannot capture outer closures (checked consistently on both small and large inputs).
- **`SharedArrayBuffer` compaction**: numeric `TypedArray` pipelines execute 2-pass `count-then-write` compaction with `byteOffset`/`length` slice safety for `.subarray()` and explicit `.numeric(...)` policy enforcement.
- **Pool cleanup**: call `await disposeWorkerPool()` to shut down idle workers early when needed (workers are also `unref()`'d on idle).
- **Conservative threshold (`50_000`)**: arrays below `minElementsThreshold` run sequentially on the main thread to avoid worker IPC overhead on small inputs.
