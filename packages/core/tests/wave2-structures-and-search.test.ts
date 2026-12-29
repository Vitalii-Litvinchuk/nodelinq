import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createFrozenDictionary, createFrozenSet } from '../src/collections/frozen/index.ts';
import { createPriorityQueue } from '../src/collections/priority-queue/index.ts';
import {
  createByteSearchValues,
  createCharSearchValues,
  createStringSearchValues,
} from '../src/search/values/index.ts';

describe('@nodelinq/core/collections/priority-queue (Wave 2)', () => {
  it('maintains 4-ary min-heap ordering with numeric Float64Array SoA, Floyd heapify, and replace ops', () => {
    const pq = createPriorityQueue<string, number>({
      numericPriority: true,
      initialItems: [
        ['p50', 50],
        ['p10', 10],
        ['p30', 30],
        ['p20', 20],
        ['p40', 40],
        ['p5', 5],
      ],
    });
    assert.equal(pq.count, 6);
    assert.equal(pq.peek(), 'p5');
    assert.equal(pq.dequeue(), 'p5');

    // enqueueDequeue returns incoming element directly if it has higher priority (lower value) than root
    assert.equal(pq.enqueueDequeue('p1', 1), 'p1');
    assert.equal(pq.peek(), 'p10');

    // enqueueDequeue swaps with root when incoming priority > root priority
    assert.equal(pq.enqueueDequeue('p25', 25), 'p10');
    assert.equal(pq.dequeueEnqueue('p35', 35), 'p20');

    const rem = pq.remove('p30');
    assert.deepEqual(rem, { removed: true, element: 'p30', priority: 30 });
    assert.deepEqual(pq.remove('missing'), { removed: false });

    pq.enqueueRange([
      ['p2', 2],
      ['p99', 99],
      ['p15', 15],
      ['p60', 60],
      ['p70', 70],
    ]);

    const drained: string[] = [];
    while (!pq.isEmpty) {
      drained.push(pq.dequeue());
    }
    assert.deepEqual(drained, ['p2', 'p15', 'p25', 'p35', 'p40', 'p50', 'p60', 'p70', 'p99']);
    assert.deepEqual(pq.tryPeek(), { ok: false });
    assert.deepEqual(pq.tryDequeue(), { ok: false });
    assert.throws(() => pq.dequeue(), RangeError);

    pq.enqueue('x', 1);
    pq.clear();
    assert.equal(pq.isEmpty, true);
  });
});

describe('@nodelinq/core/collections/frozen (Wave 2)', () => {
  it('selects empty, small, int32-dense, fast-string, and length-mask-map strategies accurately', () => {
    const empty = createFrozenDictionary<string, number>([]);
    assert.equal(empty.strategy, 'empty');
    assert.equal(empty.has('a'), false);
    assert.deepEqual(empty.tryGetValue('a'), { ok: false });

    const small = createFrozenDictionary<string, number | undefined>([
      ['a', undefined],
      ['b', 2],
    ]);
    assert.equal(small.strategy, 'small');
    assert.deepEqual(small.tryGetValue('a'), { ok: true, value: undefined });
    assert.equal(small.getOrDefault('missing', 99), 99);

    const intEntries: Array<readonly [number, string]> = [];
    for (let i = 100; i < 125; i++) {
      intEntries.push([i, `v${String(i)}`]);
    }
    const dense = createFrozenDictionary(intEntries);
    assert.equal(dense.strategy, 'int32-dense');
    assert.equal(dense.get(110), 'v110');
    assert.equal(dense.has(99), false);
    assert.equal(dense.has(125), false);

    const fastPairs: Array<readonly [string, number]> = [
      ['toString', 1],
      ['constructor', 2],
      ['valueOf', 3],
      ['alpha', 4],
      ['beta', 5],
      ['gamma', 6],
      ['delta', 7],
      ['epsilon', 8],
      ['zeta', 9],
      ['eta', 10],
    ];
    const fast = createFrozenDictionary(fastPairs);
    assert.equal(fast.strategy, 'fast-string');
    assert.equal(fast.get('toString'), 1);
    assert.equal(fast.get('constructor'), 2);
    assert.equal(fast.has('hasOwnProperty'), false);

    // Array-index keys or __proto__ or unicode fall back safely to length-mask-map
    const protoSafe = createFrozenSet(['__proto__', '0', '1', '2', '3', '4', '5', '6', '7', 'ключ']);
    assert.equal(protoSafe.strategy, 'length-mask-map');
    assert.equal(protoSafe.has('__proto__'), true);
    assert.equal(protoSafe.has('ключ'), true);
    assert.equal(protoSafe.has('missing'), false);
  });
});

describe('@nodelinq/core/search/values (Wave 2)', () => {
  it('handles char bitsets, Unicode code units, bytes, and <=16 vs >16 Aho-Corasick string search', () => {
    const vowels = createCharSearchValues('aeiouЯ');
    assert.equal(vowels.contains('a'), true);
    assert.equal(vowels.contains('z'), false);
    assert.equal(vowels.contains('bcda'), true);
    assert.equal(vowels.indexOfAny('rhythm'), -1);
    assert.equal(vowels.indexOfAny('hello Я!'), 1);
    assert.equal(vowels.indexOfAny('hello Я!', 5), 6);
    assert.equal(vowels.indexOfAnyExcept('aaeei'), -1);
    assert.equal(vowels.indexOfAnyExcept('aaab'), 3);
    assert.equal(vowels.lastIndexOfAny('apple'), 4);
    assert.equal(vowels.lastIndexOfAnyExcept('eeeaa'), -1);
    assert.equal(vowels.lastIndexOfAnyExcept('xeaa'), 0);

    const bytes = createByteSearchValues([0x0a, 0x0d, 0xff]);
    const buf = new Uint8Array([1, 2, 0x0d, 3, 0xff]);
    assert.equal(bytes.contains(0x0d), true);
    assert.equal(bytes.contains(0x00), false);
    assert.equal(bytes.contains(buf), true);
    assert.equal(bytes.indexOfAny(buf), 2);
    assert.equal(bytes.lastIndexOfAny(buf), 4);
    assert.equal(bytes.indexOfAnyExcept(new Uint8Array([0x0a, 0x0d, 5])), 2);
    assert.throws(() => createByteSearchValues([256]), RangeError);

    // <= 16 needles: escaped RegExp alternation
    const smallNeedles = createStringSearchValues(['err.timeout', 'WARN', 'crit[0]'], {
      comparison: 'ordinalIgnoreCase',
    });
    assert.equal(smallNeedles.contains('ok warn ok'), true);
    assert.equal(smallNeedles.indexOfAny('prefix CRIT[0] suffix ERR.TIMEOUT'), 7);
    assert.equal(smallNeedles.lastIndexOfAny('prefix CRIT[0] suffix ERR.TIMEOUT'), 22);

    // > 16 needles: flat Int32Array Aho-Corasick
    const manyNeedles = Array.from({ length: 24 }, (_, i) => `tok_${String(i).padStart(2, '0')}`);
    const ac = createStringSearchValues(manyNeedles);
    assert.equal(ac.contains('hello world'), false);
    assert.equal(ac.indexOfAny('abc tok_19 def tok_03'), 4);
    assert.equal(ac.lastIndexOfAny('abc tok_19 def tok_03'), 15);
    assert.equal(ac.indexOfAnyExcept('tok_00x'), 1);
  });
});
