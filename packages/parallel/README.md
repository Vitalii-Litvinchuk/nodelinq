# @nodelinq/parallel

[![npm version](https://img.shields.io/npm/v/@nodelinq/parallel?style=flat-square)](https://www.npmjs.com/package/@nodelinq/parallel)
[![npm downloads](https://img.shields.io/npm/dm/@nodelinq/parallel?style=flat-square)](https://www.npmjs.com/package/@nodelinq/parallel)
[![install size](https://packagephobia.com/badge?p=@nodelinq/parallel)](https://packagephobia.com/result?p=@nodelinq/parallel)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](https://github.com/Vitalii-Litvinchuk/nodelinq/blob/main/LICENSE)

Multi-core PLINQ for Node.js `worker_threads` with zero-copy `SharedArrayBuffer` 2-pass compaction, explicit `env`, `AbortSignal`, and automatic single-threaded fallback. Built on [`@nodelinq/core`](https://www.npmjs.com/package/@nodelinq/core).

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

- **Explicit `env`**: worker functions run in isolated V8 heaps and cannot capture outer closures.
- **Zero-copy `SharedArrayBuffer`**: numeric `TypedArray` pipelines execute 2-pass `count-then-write` compaction with no per-element `Atomics.add` contention.
- **Lazy `unref()` pool**: workers start only when needed, unref immediately, and terminate after idle timeout so the process exits cleanly.
- **Safe fallback**: arrays below `minElementsThreshold` (default `10_000`) or Node runs with `--disallow-code-generation-from-strings` fall back sequentially (or throw with `fallbackMode: 'throw'`).
