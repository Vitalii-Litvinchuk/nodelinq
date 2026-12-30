# @nodelinq/async

[![npm version](https://img.shields.io/npm/v/@nodelinq/async?style=flat-square)](https://www.npmjs.com/package/@nodelinq/async)
[![npm downloads](https://img.shields.io/npm/dm/@nodelinq/async?style=flat-square)](https://www.npmjs.com/package/@nodelinq/async)
[![install size](https://packagephobia.com/badge?p=@nodelinq/async)](https://packagephobia.com/result?p=@nodelinq/async)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](https://github.com/Vitalii-Litvinchuk/nodelinq/blob/main/LICENSE)

Batched async LINQ for Node.js 22+ with `isThenable()` fast-paths, bounded concurrency, `AbortSignal`, `Symbol.asyncDispose`, and Node.js `Readable` shape preservation. Built on [`@nodelinq/core`](https://www.npmjs.com/package/@nodelinq/core).

## Usage

```ts
import { async$ } from '@nodelinq/async';
// Opt into `.asAsync()` chaining on `@nodelinq/core` sequences:
// import '@nodelinq/async/register';
// or opt into global AsyncIterator / Readable bridge (also registers `.asAsync()`):
// import '@nodelinq/async/bridge';
// or fallback `.linq` property when `.$` conflicts:
// import '@nodelinq/async/bridge-linq';

const lazy = async$(asyncGen()).where((x) => x.ok).select((x) => x.id).$;
const stream = async$(readable).where(isValid).select(transform, { concurrency: 8 }).$;
const list = await async$(readable).take(100).to(Array);
```

- Internal micro-batch protocol (`batchSize = 64` by default) amortizes `Promise` overhead.
- **`asyncFromBatches(source, { signal, cleanup })`** ingests cursor sources that already yield batch arrays (such as `postgres.js .cursor(1000)`) directly without flattening rows into per-item `async function*` generators.
- Synchronous callbacks stay on the flat loop fast-path with zero wasted `await`s.
- Early termination (`.take()`, `.first()`, errors) and `await using` destroy underlying `Readable` streams cleanly.

## Autonomous Subpath Primitives (Tree-Shakeable)

Tree-shakeable subpaths that do not pull `AsyncSeq` (with `node` / `browser` split conditions where applicable):

- **`@nodelinq/async/channels`**: `createBoundedChannel` (`wait`, `dropOldest`, `dropNewest`, `dropWrite`), `createUnboundedChannel`, `ChannelClosedError`.
- **`@nodelinq/async/channels/prioritized`**: `createUnboundedPrioritizedChannel` backed by a 4-ary priority queue.
- **`@nodelinq/async/timers`**: `createPeriodicTimer` (missed-tick coalescing, single-consumer lock, `TimeProviderLike` injection).
- **`@nodelinq/async/rate-limiting`**: `createConcurrencyLimiter`, `createFixedWindowRateLimiter`, `createSlidingWindowRateLimiter`, `createTokenBucketRateLimiter`, `createPartitionedRateLimiter`, `createChainedRateLimiter`.
- **`@nodelinq/async/resilience`**: `createResiliencePipeline` with `retry` (`DecorrelatedJitterBackoffV2`), `circuitBreaker`, `timeout`, `hedging`, `fallback`, `rateLimiter`, and `getActiveResilienceContext` (`AsyncLocalStorage` in Node, stack in browser).
- **`@nodelinq/async/dataflow`**: TPL-style `createBufferBlock`, `createTransformBlock`, `createTransformManyBlock`, `createActionBlock`, `createBatchBlock`, `createJoinBlock` (2PC `greedy: false`), `createBatchedJoinBlock`, `createBroadcastBlock`, `createWriteOnceBlock`, `nullTarget`, `sendAsync`, and `receiveAsync`.

```ts
import { createBoundedChannel } from '@nodelinq/async/channels';
import { createPeriodicTimer } from '@nodelinq/async/timers';
import { createTokenBucketRateLimiter } from '@nodelinq/async/rate-limiting';
import { createResiliencePipeline, retry, timeout } from '@nodelinq/async/resilience';
import { createBufferBlock, createActionBlock } from '@nodelinq/async/dataflow';

const ch = createBoundedChannel<string>(16, { fullMode: 'wait' });
const timer = createPeriodicTimer(250);
const limiter = createTokenBucketRateLimiter({ tokenLimit: 20, tokensPerPeriod: 5, replenishmentPeriodMs: 1000 });
const pipeline = createResiliencePipeline([retry({ maxRetryAttempts: 3 }), timeout({ timeoutMs: 2000 })]);
const buf = createBufferBlock<number>();
buf.linkTo(createActionBlock((n) => console.log(n)));
```
