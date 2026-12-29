import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createActionBlock,
  createBatchedJoinBlock,
  createBatchBlock,
  createBroadcastBlock,
  createBufferBlock,
  createJoinBlock,
  createTransformBlock,
  createTransformManyBlock,
  createWriteOnceBlock,
  nullTarget,
  receiveAsync,
  sendAsync,
} from '../src/dataflow/index.ts';

describe('@nodelinq/async/dataflow (Wave 4)', () => {
  it('routes BufferBlock -> TransformBlock (ensureOrdered) -> TransformManyBlock -> filtered ActionBlock + nullTarget', async () => {
    const buffer = createBufferBlock<number>({ boundedCapacity: 2 });
    const transform = createTransformBlock<number, number>(
      async (x) => {
        // Reverse finish times to test ensureOrdered: true
        await new Promise((r) => setTimeout(r, x === 1 ? 15 : 1));
        return x * 10;
      },
      { maxDegreeOfParallelism: 2, ensureOrdered: true },
    );
    const expand = createTransformManyBlock<number, number>((x) => [x, x + 1]);
    const evens: number[] = [];
    const sink = createActionBlock<number>((x) => { evens.push(x); });

    buffer.linkTo(transform, { propagateCompletion: true });
    transform.linkTo(expand, { propagateCompletion: true });
    expand.linkTo(sink, { propagateCompletion: true }, (x) => x % 2 === 0);
    expand.linkTo(nullTarget(), { propagateCompletion: false });

    assert.equal(await sendAsync(buffer, 1), true);
    assert.equal(await sendAsync(buffer, 2), true);
    assert.equal(await sendAsync(buffer, 3), true);
    buffer.complete();

    await sink.completion;
    assert.deepEqual(evens, [10, 20, 30]);
  });

  it('supports deadlock-free greedy: false 2PC JoinBlock, BatchBlock, BroadcastBlock, WriteOnceBlock, and BatchedJoinBlock', async () => {
    // 2PC non-greedy JoinBlock across two bounded buffers (bufferB cannot drop items unless both can pair)
    const bufA = createBufferBlock<string>();
    const bufB = createBufferBlock<number>();
    const join = createJoinBlock<string, number>({ greedy: false });
    const paired: Array<readonly [string, number]> = [];
    const outSink = createActionBlock<readonly [string, number]>((p) => { paired.push(p); });

    bufA.linkTo(join.target1, { propagateCompletion: true });
    bufB.linkTo(join.target2, { propagateCompletion: true });
    join.linkTo(outSink, { propagateCompletion: true });

    await sendAsync(bufA, 'a');
    await sendAsync(bufA, 'b');
    // Still unconsumed in bufA until bufB provides items
    assert.equal(bufA.inputCount, 2);

    await sendAsync(bufB, 1);
    assert.equal(bufA.inputCount, 1);
    await sendAsync(bufB, 2);
    assert.equal(bufA.inputCount, 0);

    bufA.complete();
    bufB.complete();
    await outSink.completion;
    assert.deepEqual(paired, [['a', 1], ['b', 2]]);

    // BatchBlock + triggerBatch
    const batcher = createBatchBlock<number>(2);
    await sendAsync(batcher, 1);
    await sendAsync(batcher, 2);
    await sendAsync(batcher, 3);
    batcher.triggerBatch();
    batcher.complete();
    assert.deepEqual(await receiveAsync(batcher), [1, 2]);
    assert.deepEqual(await receiveAsync(batcher), [3]);
    await batcher.completion;

    // BroadcastBlock & WriteOnceBlock
    const bc = createBroadcastBlock<number>((x) => x + 0);
    const wo = createWriteOnceBlock<number>();
    bc.linkTo(wo);
    await sendAsync(bc, 7);
    await sendAsync(bc, 99);
    assert.equal(await receiveAsync(wo), 7);
    await wo.completion;
    bc.complete();

    // BatchedJoinBlock
    const bj = createBatchedJoinBlock<string, number>(3);
    await sendAsync(bj.target1, 'x');
    await sendAsync(bj.target2, 10);
    await sendAsync(bj.target2, 20);
    bj.complete();
    assert.deepEqual(await receiveAsync(bj), [['x'], [10, 20]]);
    await bj.completion;
  });

  it('faults downstream blocks immediately when propagateCompletion is set', async () => {
    const src = createBufferBlock<number>();
    const sink = createActionBlock<number>(() => {});
    src.linkTo(sink, { propagateCompletion: true });

    src.fault(new Error('pipeline exploded'));
    await assert.rejects(() => src.completion, /pipeline exploded/);
    await assert.rejects(() => sink.completion, /pipeline exploded/);
  });
});
