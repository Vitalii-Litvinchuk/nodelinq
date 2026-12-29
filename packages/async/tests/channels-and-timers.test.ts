import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createFakeTimeProvider } from '../../core/src/time/testing/index.ts';
import { async$ } from '../src/index.ts';
import {
  ChannelClosedError,
  createBoundedChannel,
  createUnboundedChannel,
} from '../src/channels/index.ts';
import { createUnboundedPrioritizedChannel } from '../src/channels/prioritized.ts';
import { createPeriodicTimer } from '../src/timers/node.ts';

describe('@nodelinq/async/channels', () => {
  it('supports unbounded FIFO read/write, readAllAsync, and dotnet/runtime#123544 completion on final tryRead()', async () => {
    const ch = createUnboundedChannel<number>({ singleReader: true });
    assert.equal(ch.writer.tryWrite(10), true);
    assert.equal(ch.writer.tryWrite(20), true);
    assert.equal(ch.reader.count, 2);

    assert.equal(ch.writer.tryComplete(), true);
    assert.equal(ch.writer.tryComplete(), false);
    assert.equal(ch.writer.tryWrite(30), false);
    assert.throws(() => ch.writer.complete(), ChannelClosedError);

    let completed = false;
    void ch.reader.completion.then(() => {
      completed = true;
    });

    const first = ch.reader.tryRead();
    assert.deepEqual(first, { ok: true, value: 10 });
    await Promise.resolve();
    assert.equal(completed, false);

    // Final synchronous tryRead() after close must settle reader.completion immediately.
    const second = ch.reader.tryRead();
    assert.deepEqual(second, { ok: true, value: 20 });
    await ch.reader.completion;
    assert.equal(completed, true);
    assert.deepEqual(ch.reader.tryRead(), { ok: false });
  });

  it('implements all 4 BoundedChannelFullModes (wait, dropOldest, dropNewest, dropWrite)', async () => {
    const waitCh = createBoundedChannel<number>({ capacity: 2, fullMode: 'wait' });
    await waitCh.writer.writeAsync(1);
    await waitCh.writer.writeAsync(2);
    assert.equal(waitCh.writer.tryWrite(3), false);

    let thirdWritten = false;
    const write3 = waitCh.writer.writeAsync(3).then(() => {
      thirdWritten = true;
    });
    await Promise.resolve();
    assert.equal(thirdWritten, false);
    assert.deepEqual(waitCh.reader.tryRead(), { ok: true, value: 1 });
    await write3;
    assert.equal(thirdWritten, true);
    assert.deepEqual(waitCh.reader.tryRead(), { ok: true, value: 2 });
    assert.deepEqual(waitCh.reader.tryRead(), { ok: true, value: 3 });

    const droppedOld: number[] = [];
    const dropOldCh = createBoundedChannel<number>({
      capacity: 2,
      fullMode: 'dropOldest',
      onItemDropped: (x) => droppedOld.push(x),
    });
    dropOldCh.writer.tryWrite(1);
    dropOldCh.writer.tryWrite(2);
    dropOldCh.writer.tryWrite(3);
    assert.deepEqual(droppedOld, [1]);
    assert.deepEqual([dropOldCh.reader.tryRead(), dropOldCh.reader.tryRead()], [
      { ok: true, value: 2 },
      { ok: true, value: 3 },
    ]);

    const droppedNew: number[] = [];
    const dropNewCh = createBoundedChannel<number>({
      capacity: 2,
      fullMode: 'dropNewest',
      onItemDropped: (x) => droppedNew.push(x),
    });
    dropNewCh.writer.tryWrite(1);
    dropNewCh.writer.tryWrite(2);
    dropNewCh.writer.tryWrite(3);
    assert.deepEqual(droppedNew, [2]);
    assert.deepEqual([dropNewCh.reader.tryRead(), dropNewCh.reader.tryRead()], [
      { ok: true, value: 1 },
      { ok: true, value: 3 },
    ]);

    const droppedWrite: number[] = [];
    const dropWriteCh = createBoundedChannel<number>({
      capacity: 2,
      fullMode: 'dropWrite',
      onItemDropped: (x) => droppedWrite.push(x),
    });
    dropWriteCh.writer.tryWrite(1);
    dropWriteCh.writer.tryWrite(2);
    dropWriteCh.writer.tryWrite(3);
    assert.deepEqual(droppedWrite, [3]);
    assert.deepEqual([dropWriteCh.reader.tryRead(), dropWriteCh.reader.tryRead()], [
      { ok: true, value: 1 },
      { ok: true, value: 2 },
    ]);
  });

  it('multiplexes 100 concurrent AbortSignal waiters with 0 MaxListenersExceededWarning', async () => {
    const warnings: string[] = [];
    const onWarn = (w: Error): void => {
      warnings.push(w.name);
    };
    process.on('warning', onWarn);

    try {
      const ch = createUnboundedChannel<number>();
      const ac = new AbortController();
      const waiters: Promise<unknown>[] = [];
      for (let i = 0; i < 100; i++) {
        waiters.push(ch.reader.readAsync(ac.signal));
      }
      ac.abort(new Error('bulk abort'));
      const settled = await Promise.allSettled(waiters);
      assert.equal(settled.filter((s) => s.status === 'rejected').length, 100);
      await new Promise((r) => setImmediate(r));
      assert.equal(warnings.filter((w) => w === 'MaxListenersExceededWarning').length, 0);
    } finally {
      process.off('warning', onWarn);
    }
  });

  it('integrates cleanly with async$(channel.reader.readAllAsync()) without prototype coupling', async () => {
    const ch = createUnboundedChannel<number>();
    void (async () => {
      await ch.writer.writeAsync(1);
      await ch.writer.writeAsync(2);
      await ch.writer.writeAsync(3);
      await ch.writer.writeAsync(4);
      ch.writer.complete();
    })();

    const evens = await async$(ch.reader.readAllAsync())
      .where((x) => x % 2 === 0)
      .select((x) => x * 10)
      .to(Array);
    assert.deepEqual(evens, [20, 40]);
  });

  it('orders items by priority in @nodelinq/async/channels/prioritized', async () => {
    interface Job {
      readonly id: string;
      readonly priority: number;
    }
    const ch = createUnboundedPrioritizedChannel<Job>({
      comparator: (a, b) => a.priority - b.priority,
    });
    ch.writer.tryWrite({ id: 'low', priority: 10 });
    ch.writer.tryWrite({ id: 'high', priority: 1 });
    ch.writer.tryWrite({ id: 'mid', priority: 5 });
    ch.writer.complete();

    const order: string[] = [];
    for await (const job of ch.reader.readAllAsync()) {
      order.push(job.id);
    }
    assert.deepEqual(order, ['high', 'mid', 'low']);
    await ch.reader.completion;
  });
});

describe('@nodelinq/async/timers (PeriodicTimer)', () => {
  it('coalesces missed ticks, enforces single-consumer, preserves signaled tick on period change, and handles dispose vs abort', async () => {
    const fake = createFakeTimeProvider();
    const timer = createPeriodicTimer(100, { timeProvider: fake });

    try {
      // Simulate slow consumer body spanning 350ms -> 3 ticks coalesce into 1 signaled tick.
      await fake.advanceAsync(350);
      assert.equal(await timer.waitForNextTickAsync(), true);

      // Next wait blocks until remaining 50ms elapses (no catch-up storm).
      let secondResolved = false;
      const p2 = timer.waitForNextTickAsync().then((ok) => {
        secondResolved = ok;
        return ok;
      });

      // Single-consumer guard throws when second consumer tries to wait concurrently.
      assert.throws(() => timer.waitForNextTickAsync());

      await fake.advanceAsync(49);
      assert.equal(secondResolved, false);
      await fake.advanceAsync(1);
      assert.equal(await p2, true);

      // Changing period preserves an already signaled unconsumed tick.
      await fake.advanceAsync(100);
      timer.period = 200;
      assert.equal(await timer.waitForNextTickAsync(), true);

      // AbortSignal rejects waiting promise immediately with signal.reason.
      const ac = new AbortController();
      const abortedTick = timer.waitForNextTickAsync(ac.signal);
      ac.abort(new Error('timer aborted'));
      await assert.rejects(() => abortedTick, /timer aborted/);

      // dispose() resolves waiting promise silently with false.
      const closingTick = timer.waitForNextTickAsync();
      timer.dispose();
      assert.equal(await closingTick, false);
      assert.equal(fake.activeTimerCount, 0);
    } finally {
      timer[Symbol.dispose]();
    }
  });
});
