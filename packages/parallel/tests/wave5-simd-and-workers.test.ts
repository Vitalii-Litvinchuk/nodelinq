import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createActionBlock } from '../../async/src/dataflow/index.ts';
import { createByteSearchValues } from '../../core/src/search/values/index.ts';
import { createWorkerActionBlock, createWorkerTransformBlock } from '../src/dataflow-workers/index.ts';
import { createSimdByteSearchValues } from '../src/search-simd/index.ts';

describe('@nodelinq/parallel/search-simd (Wave 5)', () => {
  it('matches scalar @nodelinq/core/search/values bitset across >16KB buffers and tail boundaries', async () => {
    const targets = [0x00, 0x0a, 0x0f, 0x10, 0x7f, 0x80, 0x85, 0xff];
    const simd = await createSimdByteSearchValues(targets, { simdThresholdBytes: 4096 });
    const scalar = await createSimdByteSearchValues(targets, { disableWasm: true });
    const coreScalar = createByteSearchValues(targets);

    assert.equal(simd.simdActive, true);
    assert.equal(scalar.simdActive, false);

    // 20 KB buffer hitting in SIMD region and in non-16-aligned tail
    const big = new Uint8Array(20 * 1024 + 7);
    big.fill(0x41);
    big[16_389] = 0x85;

    assert.equal(simd.contains(0x85), true);
    assert.equal(simd.contains(0x41), false);
    assert.equal(simd.indexOfAny(big), 16_389);
    assert.equal(simd.indexOfAny(big), coreScalar.indexOfAny(big));
    assert.equal(simd.indexOfAny(big, 16_390), -1);
    assert.equal(simd.lastIndexOfAny(big), 16_389);

    // Test except scan in SIMD path
    const uniform = new Uint8Array(10_000).fill(0x0a);
    uniform[9_999] = 0x42; // inside tail
    assert.equal(simd.indexOfAnyExcept(uniform), 9_999);
    assert.equal(simd.indexOfAnyExcept(uniform), scalar.indexOfAnyExcept(uniform));
  });
});

describe('@nodelinq/parallel/dataflow-workers (Wave 5)', () => {
  it('processes items via static ESM worker_threads moduleUrl (0 eval) and links cleanly into async/dataflow', async () => {
    const fixtureUrl = new URL('./worker-block-fixture.mjs', import.meta.url);
    const tx = createWorkerTransformBlock<number, number>({
      processor: { moduleUrl: fixtureUrl, exportName: 'doublePayload' },
      maxDegreeOfParallelism: 2,
      ensureOrdered: true,
    });

    const out: number[] = [];
    const sink = createActionBlock<number>((v) => { out.push(v); });
    tx.linkTo(sink, { propagateCompletion: true });

    for (const n of [1, 2, 3, 4, 5]) {
      assert.equal(tx.offerMessage(n, n), 'accepted');
    }
    tx.complete();
    await sink.completion;
    assert.deepEqual(out, [2, 4, 6, 8, 10]);

    // Test transferables + WorkerActionBlock
    const ab = new Uint8Array([10, 20, 30]).buffer;
    const action = createWorkerActionBlock<ArrayBuffer>({
      processor: { moduleUrl: fixtureUrl, exportName: 'sumBufferBytes' },
      transferables: (buf) => [buf],
    });
    assert.equal(action.offerMessage(1, ab), 'accepted');
    assert.equal(ab.byteLength, 0); // transferred cleanly to worker
    action.complete();
    await action.completion;
  });
});
