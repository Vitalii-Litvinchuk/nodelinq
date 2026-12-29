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

const lazy = async$(asyncGen()).where((x) => x.ok).select((x) => x.id).$;
const stream = async$(readable).where(isValid).select(transform, { concurrency: 8 }).$;
const list = await async$(readable).take(100).to(Array);
```

- Internal micro-batch protocol (`batchSize = 64` by default) amortizes `Promise` overhead.
- **`asyncFromBatches(source, { signal, cleanup })`** ingests cursor sources that already yield batch arrays (such as `postgres.js .cursor(1000)`) directly without flattening rows into per-item `async function*` generators.
- Synchronous callbacks stay on the flat loop fast-path with zero wasted `await`s.
- Early termination (`.take()`, `.first()`, errors) and `await using` destroy underlying `Readable` streams cleanly.

## Autonomous Channels & PeriodicTimer

Tree-shakeable subpaths that do not pull `AsyncSeq`:

```ts
import { createBoundedChannel, createUnboundedChannel } from '@nodelinq/async/channels';
import { createPeriodicTimer } from '@nodelinq/async/timers';

const ch = createBoundedChannel<string>(16, { fullMode: 'wait' });
const timer = createPeriodicTimer(250);
```
