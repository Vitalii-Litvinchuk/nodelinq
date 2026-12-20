import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { afterEach, describe, it } from 'node:test';
import { $ } from '@nodelinq/core';
import {
  async$,
  asyncFromBatches,
  installAsyncBridge,
  registerAsyncExtension,
  uninstallAsyncBridge,
  unregisterAsyncExtension,
} from '../src/index.ts';
import type {} from '../src/register-types.d.ts';

afterEach(() => {
  uninstallAsyncBridge();
  unregisterAsyncExtension();
});

describe('@nodelinq/async', () => {
  it('supports batched sync fast-path and keeps AsyncIterator lazy on second .$', async () => {
    let produced = 0;
    async function* gen() {
      for (let i = 1; i <= 5; i++) {
        produced++;
        yield i;
      }
    }
    const seq = async$(gen(), 1).where((x) => x % 2 === 1).select((x) => x * 10);
    assert.equal(produced, 0);

    const lazy = seq.$;
    assert.equal(produced, 0);
    const first = await lazy.next();
    assert.equal(first.value, 10);
    assert.equal(produced, 1);

    const rest: number[] = [];
    for await (const v of lazy) {
      rest.push(v);
    }
    assert.deepEqual(rest, [30, 50]);
  });

  it('bounds concurrency while preserving order and supports unordered mode', async () => {
    let active = 0;
    let peak = 0;
    const delays = [30, 5, 20, 1];
    const ordered = await async$(delays)
      .select(
        async (ms, i) => {
          active++;
          peak = Math.max(peak, active);
          await new Promise((r) => setTimeout(r, ms));
          active--;
          return i;
        },
        { concurrency: 2, ordered: 'ordered' },
      )
      .toArray();
    assert.deepEqual(ordered, [0, 1, 2, 3]);
    assert.ok(peak <= 2);

    const unordered = await async$(delays)
      .select(
        async (ms, i) => {
          await new Promise((r) => setTimeout(r, ms));
          return i;
        },
        { concurrency: 4, ordered: 'unordered' },
      )
      .toArray();
    assert.deepEqual([...unordered].sort((a, b) => a - b), [0, 1, 2, 3]);
  });

  it('preserves Readable shape and destroys source stream on early take()', async () => {
    const source = Readable.from([1, 2, 3, 4, 5, 6, 7, 8], { objectMode: true });
    const outStream = async$(source).where((x: unknown) => (x as number) % 2 === 0).take(2).$;
    assert.ok(outStream instanceof Readable);
    assert.equal(outStream.readableObjectMode, true);

    const collected: unknown[] = [];
    for await (const chunk of outStream) {
      collected.push(chunk);
    }
    assert.deepEqual(collected, [2, 4]);
    assert.equal(source.destroyed, true);
  });

  it('honors AbortSignal cancellation and Symbol.asyncDispose', async () => {
    const controller = new AbortController();
    const source = Readable.from([1, 2, 3, 4], { objectMode: true });
    const seq = async$(source).withSignal(controller.signal);
    controller.abort(new Error('cancelled'));
    await assert.rejects(() => seq.toArray(), /cancelled/);

    const disposable = Readable.from([1, 2], { objectMode: true });
    const asyncSeq = async$(disposable);
    await asyncSeq[Symbol.asyncDispose]();
    assert.equal(disposable.destroyed, true);
  });

  it('supports scalar terminals and opt-in async bridge', async () => {
    installAsyncBridge();
    assert.equal('$' in Readable.prototype, true);
    const items = await async$([1, 2, 2, 3]).distinct().toArray();
    assert.deepEqual(items, [1, 2, 3]);
    assert.equal(await async$([1, 2, 3]).count(), 3);
    assert.equal(await async$([1, 2, 3]).first((x) => x > 1), 2);
    assert.equal(await async$([1, 2, 3]).reduce(0, (a, b) => a + b), 6);
    assert.equal(await async$([1, 2, 3]).any((x) => x === 3), true);
    assert.equal(await async$([1, 2, 3]).all((x) => x > 0), true);

    const counts = await async$(['a', 'b', 'a']).countBy((x) => x);
    assert.deepEqual([...counts.entries()], [['a', 2], ['b', 1]]);

    const stream = Readable.from([10, 20, 30], { objectMode: true }) as Readable & { $: any };
    const doubled = await stream.$.select((x: number) => x * 2).toArray();
    assert.deepEqual(doubled, [20, 40, 60]);
  });

  it('chains directly from @nodelinq/core sequences via .asAsync() and preserves shape', async () => {
    registerAsyncExtension();
    const arr = await $([1, 2, 3, 4])
      .where((x) => x > 1)
      .asAsync()
      .select(async (x) => x * 10).$;
    assert.deepEqual(arr, [20, 30, 40]);

    const str = await $('a b c')
      .where((c) => c !== ' ')
      .asAsync()
      .select(async (c) => c.toUpperCase()).$;
    assert.equal(str, 'ABC');

    const f64 = await $(new Float64Array([1, 2, 3]))
      .where((x) => x >= 2)
      .asAsync()
      .select(async (x) => x * 1.5).$;
    assert.ok(f64 instanceof Float64Array);
    assert.deepEqual([...f64], [3, 4.5]);
  });

  it('streams pre-batched cursor sources via asyncFromBatches() without flattening and cleans up on early take()', async () => {
    let cleaned = false;
    async function* cursorBatches() {
      yield [1, 2, 3];
      yield [4, 5, 6];
      yield [7, 8, 9];
    }
    const seq = asyncFromBatches(cursorBatches(), {
      cleanup: () => {
        cleaned = true;
      },
    });
    const out = await seq.where((x) => x % 2 === 0).take(2).toArray();
    assert.deepEqual(out, [2, 4]);
    assert.equal(cleaned, true);

    // Sync batch iterable + AbortSignal
    const syncBatches = [[10, 20], [], [30, 40]];
    assert.equal(await asyncFromBatches(syncBatches).reduce(0, (a, b) => a + b), 100);

    const ac = new AbortController();
    ac.abort(new Error('stopped'));
    await assert.rejects(() => asyncFromBatches(syncBatches, { signal: ac.signal }).toArray(), /stopped/);

    // Invalid sources
    assert.throws(() => asyncFromBatches(null as unknown as Iterable<readonly number[]>), TypeError);
  });
});
