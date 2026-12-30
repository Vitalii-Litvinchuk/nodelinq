# @nodelinq/live

[![npm version](https://img.shields.io/npm/v/@nodelinq/live?style=flat-square)](https://www.npmjs.com/package/@nodelinq/live)
[![npm downloads](https://img.shields.io/npm/dm/@nodelinq/live?style=flat-square)](https://www.npmjs.com/package/@nodelinq/live)
[![install size](https://packagephobia.com/badge?p=@nodelinq/live)](https://packagephobia.com/result?p=@nodelinq/live)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](https://github.com/Vitalii-Litvinchuk/nodelinq/blob/main/LICENSE)

Incremental live collections and **O(log N)** B-Tree indexed LINQ views for Node.js 24+ — **zero deep Proxy magic**, deterministic `using` / `Symbol.dispose` cleanup, and full compatibility with React `useSyncExternalStore`, Vue, Svelte, and Node.js SSE/WebSocket streams.

## Usage

```ts
import { createLiveCollection, createLiveParam } from '@nodelinq/live';

const orders = createLiveCollection<Order, string>((o) => o.id);
const minRisk = createLiveParam(0.85);

using topRisk = orders
  .live()
  .withParam('minRisk', minRisk)
  .where((o, p) => o.status === 'pending' && o.riskScore >= p.minRisk)
  .orderByDescending((o) => o.totalCents)
  .take(50)
  .select((o) => ({ id: o.id, total: o.totalCents }))
  .build();

topRisk.subscribe((snapshot) => console.log('Top 50 updated:', snapshot.length));
orders.setMany(initialRows);
orders.patch('ord-42', { riskScore: 0.97 }); // Updates index in O(log N)
```

## Key Properties

- **No hidden closure tracking**: external filters pass explicitly via `createLiveParam()` + `.withParam()`.
- **Batch delta coalescing**: `insert + delete → noop`, `insert + update → insert`, `update + update → update`.
- **Top-K window suppression**: mutating rows outside `[skip, skip + take)` triggers **0** listener calls and preserves the exact `snapshot()` reference.
- **Incremental grouping & aggregation**: supports `countBy`, `groupBy` (`LiveGroupedView`), and `aggregateBy` over live collections.
- **Deterministic disposal**: implements `[Symbol.dispose]()` (`using view = ...`) and `view.changes(signal)`.

## Channel Bridge (`@nodelinq/live/channels-bridge`)

Stream batches from any duck-typed readable channel directly into a `LiveCollection` (tree-shakeable subpath without coupling `@nodelinq/live` to `@nodelinq/async`):

```ts
import { fromChannelReader } from '@nodelinq/live/channels-bridge';

using bridge = fromChannelReader(channel.reader, orders);
```

## Verification & Benchmarks

- Verified step-by-step against `@nodelinq/core` full recomputation across 500 randomized insert/patch/delete steps in `packages/live/tests/live-fuzz.test.ts`.
- Micro-benchmark harness available via `npm run bench:live` (`packages/live/tests/live-bench.ts`).
