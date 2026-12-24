/**
 * Micro-benchmark: 1-row mutation on a 50,000-row collection.
 * Compares `@nodelinq/live` indexed Top-50 view vs full `@nodelinq/core` recompute.
 */

import { $ } from '@nodelinq/core';
import { createLiveCollection } from '../src/index.ts';

interface Order {
  id: number;
  status: 'paid' | 'pending';
  total: number;
  risk: number;
}

const N = 50_000;
const ITERS = 200;

const rows: Order[] = Array.from({ length: N }, (_, i) => ({
  id: i,
  status: i % 3 === 0 ? 'pending' : 'paid',
  total: (i * 2654435761) >>> 0,
  risk: (i % 100) / 100,
}));

const col = createLiveCollection<Order, number>((o) => o.id);
col.setMany(rows);

using liveTop = col
  .live()
  .where((o) => o.status === 'paid' && o.risk < 0.85)
  .orderByDescending((o) => o.total)
  .take(50)
  .build();

// Warmup
for (let i = 0; i < 20; i++) {
  col.patch(i, { total: 100_000_000 + i });
}

const liveStart = performance.now();
for (let i = 0; i < ITERS; i++) {
  col.patch(i % 1000, { total: (i * 1234567) % 10_000_000_000 });
}
const liveMs = (performance.now() - liveStart) / ITERS;

const fullStart = performance.now();
let sink = 0;
for (let i = 0; i < 20; i++) {
  const arr = [...col.values()];
  const top = $(arr)
    .where((o) => o.status === 'paid' && o.risk < 0.85)
    .orderByDescending((o) => o.total)
    .take(50).$;
  sink += top.length;
}
const fullMs = (performance.now() - fullStart) / 20;

console.log(`N=${String(N)} rows | live Top-50 snapshot.length=${String(liveTop.snapshot().length)} | sink=${String(sink)}`);
console.log(`@nodelinq/live 1-row patch: ${liveMs.toFixed(4)} ms/op`);
console.log(`@nodelinq/core full recompute: ${fullMs.toFixed(4)} ms/op`);
console.log(`Speedup: ${(fullMs / liveMs).toFixed(1)}x faster`);
