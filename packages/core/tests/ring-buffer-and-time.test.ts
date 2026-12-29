import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createRingBuffer } from '../src/collections/ring-buffer/index.ts';
import { delay, getSystemTimeProvider } from '../src/time/node.ts';
import { createFakeTimeProvider } from '../src/time/testing/index.ts';

describe('@nodelinq/core/collections/ring-buffer', () => {
  it('supports O(1) pushBack/pushFront/shift/pop, wrap-around, and dynamic 2x growth', () => {
    const rb = createRingBuffer<number>(4);
    assert.equal(rb.capacity, 4);
    assert.equal(rb.isEmpty, true);

    rb.pushBack(2);
    rb.pushBack(3);
    rb.pushFront(1);
    rb.pushBack(4);
    assert.equal(rb.length, 4);
    assert.equal(rb.peekFront(), 1);
    assert.equal(rb.peekBack(), 4);

    // Force resize from 4 -> 8 while wrapped around.
    rb.pushBack(5);
    assert.equal(rb.capacity, 8);
    assert.equal(rb.length, 5);

    assert.equal(rb.shift(), 1);
    assert.equal(rb.pop(), 5);
    assert.deepEqual([rb.shift(), rb.shift(), rb.shift()], [2, 3, 4]);
    assert.equal(rb.shift(), undefined);
    assert.equal(rb.pop(), undefined);
    assert.equal(rb.isEmpty, true);
  });

  it('nulls cleared slots and handles high-volume cycling accurately', () => {
    const rb = createRingBuffer<number>(8);
    for (let i = 0; i < 10_000; i++) {
      rb.pushBack(i);
      if (i >= 5) {
        assert.equal(rb.shift(), i - 5);
      }
    }
    assert.equal(rb.length, 5);
    rb.clear();
    assert.equal(rb.isEmpty, true);
    assert.equal(rb.peekFront(), undefined);
  });
});

describe('@nodelinq/core/time & @nodelinq/core/time/testing', () => {
  it('executes timers deterministically on FakeTimeProvider without OS waiting', async () => {
    const fake = createFakeTimeProvider(1_000_000);
    const events: string[] = [];

    const t1 = fake.createTimer(() => events.push(`t1@${String(fake.getTimestamp())}`), undefined, 100, -1);
    const t2 = fake.createTimer(() => events.push(`t2@${String(fake.getTimestamp())}`), undefined, 50, 50);

    let delayed = false;
    const delayDone = fake.delay(120).then(() => {
      delayed = true;
    });

    assert.equal(fake.activeTimerCount, 3);
    fake.advance(49);
    assert.deepEqual(events, []);
    fake.advance(51);
    assert.deepEqual(events, ['t2@50', 't1@100', 't2@100']);
    assert.equal(delayed, false);

    await fake.advanceAsync(20);
    assert.equal(delayed, true);

    assert.equal(t1.change(10, -1), true);
    t1[Symbol.dispose]();
    assert.equal(t1.change(10, -1), false);
    t2.dispose();
    assert.equal(fake.activeTimerCount, 0);
    await delayDone;
  });

  it('supports delay() AbortSignal cancellation and safe > 24.8-day segment scheduling', async () => {
    const fake = createFakeTimeProvider();
    const ac = new AbortController();
    const p = fake.delay(5000, { signal: ac.signal });
    ac.abort(new Error('delay cancelled'));
    await assert.rejects(() => p, /delay cancelled/);
    assert.equal(fake.activeTimerCount, 0);

    // > MAX_TIMEOUT_MS (30 days) on real system timer cancels cleanly with unref without Node overflow firing at 1ms.
    const sys = getSystemTimeProvider();
    let firedEarly = false;
    const longTimer = sys.createTimer(
      () => {
        firedEarly = true;
      },
      undefined,
      30 * 24 * 60 * 60 * 1000,
      -1,
      { unref: true },
    );
    await delay(10);
    longTimer.dispose();
    assert.equal(firedEarly, false);
  });
});
