import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { $ } from '@nodelinq/core';
import {
  disposeWorkerPool,
  parallel$,
  ParallelSerializationError,
  registerParallelExtension,
  unregisterParallelExtension,
} from '../src/index.ts';
import type {} from '../src/register-types.d.ts';

afterEach(async () => {
  unregisterParallelExtension();
  await disposeWorkerPool();
});

describe('@nodelinq/parallel', () => {
  it('runs sequentially below threshold and preserves TypedArray shape', async () => {
    const src = new Float64Array([1, 2, 3, 4, 5]);
    const out = await parallel$(src, {
      env: { scale: 2, min: 4 },
      minElementsThreshold: 1000,
    })
      .select((x, env) => x * env.scale)
      .where((x, env) => x >= env.min).$;
    assert.ok(out instanceof Float64Array);
    assert.deepEqual([...out], [4, 6, 8, 10]);
  });

  it('executes zero-copy SharedArrayBuffer 2-pass compaction across worker_threads', async () => {
    const size = 20_000;
    const src = new Float64Array(size);
    for (let i = 0; i < size; i++) {
      src[i] = i;
    }
    const out = await parallel$(src, {
      degreeOfParallelism: 2,
      minElementsThreshold: 1000,
      env: { factor: 3, divisor: 2 },
    })
      .where((x, env) => x % env.divisor === 0)
      .select((x, env) => x * env.factor).$;

    assert.ok(out instanceof Float64Array);
    assert.equal(out.length, size / 2);
    assert.equal(out[0], 0);
    assert.equal(out[1], 6);
    assert.equal(out[out.length - 1], (size - 2) * 3);
  });

  it('executes chunked postMessage pipelines and associative aggregate across workers', async () => {
    const items = Array.from({ length: 5000 }, (_, i) => i + 1);
    const total = await parallel$(items, {
      degreeOfParallelism: 2,
      partitioning: 'chunk',
      minElementsThreshold: 100,
      env: { mult: 2 },
    })
      .where((x) => x % 2 === 0)
      .aggregate(
        () => 0,
        (acc, x, env) => acc + x * env.mult,
        (left, right) => left + right,
      );
    const expected = items.filter((x) => x % 2 === 0).reduce((a, b) => a + b * 2, 0);
    assert.equal(total, expected);
  });

  it('rejects native/bound callbacks and honors AbortSignal cancellation', async () => {
    assert.throws(() => parallel$([1, 2, 3]).where(Boolean), ParallelSerializationError);
    assert.throws(() => parallel$([1, 2, 3]).select(Math.abs.bind(Math)), ParallelSerializationError);

    const controller = new AbortController();
    controller.abort(new Error('parallel cancelled'));
    const seq = parallel$(new Float64Array(2000), {
      degreeOfParallelism: 2,
      minElementsThreshold: 100,
      signal: controller.signal,
    }).select((x) => x + 1);
    await assert.rejects(() => seq.$, /parallel cancelled/);
  });

  it('chains directly from @nodelinq/core sequences via .asParallel() and preserves shape', async () => {
    registerParallelExtension();
    const arr = await $([1, 2, 3, 4, 5])
      .where((x) => x >= 2)
      .asParallel({ env: { mult: 10 }, minElementsThreshold: 1000 })
      .select((x, env) => x * env.mult).$;
    assert.deepEqual(arr, [20, 30, 40, 50]);

    const f64 = await $(new Float64Array([1, 2, 3, 4]))
      .where((x) => x > 1)
      .asParallel({ env: { add: 0.5 }, minElementsThreshold: 1000 })
      .select((x, env) => x + env.add).$;
    assert.ok(f64 instanceof Float64Array);
    assert.deepEqual([...f64], [2.5, 3.5, 4.5]);

    const str = await $('a b c')
      .where((c) => c !== ' ')
      .asParallel({ minElementsThreshold: 1000 })
      .select((c) => c.toUpperCase()).$;
    assert.equal(str, 'ABC');

    const setOut = await $(new Set([1, 2, 3]))
      .asParallel({ minElementsThreshold: 1000 })
      .select((x) => x % 2).$;
    assert.ok(setOut instanceof Set);
    assert.deepEqual([...setOut], [1, 0]);
  });
});
