import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { inspect } from 'node:util';
import {
  $,
  asEnumerable,
  Linq,
  SequenceConsumedError,
  ShapeViolationError,
  TextUnit,
} from '../src/core/index.ts';

describe('Core API & Shape Preservation', () => {
  it('leaves built-in prototypes completely untouched', () => {
    assert.equal('$' in Array.prototype, false);
    assert.equal('asEnumerable' in Array.prototype, false);
    assert.equal('$' in String.prototype, false);
    assert.equal('$' in Set.prototype, false);
    assert.equal('$' in Map.prototype, false);
    assert.equal('$' in Int8Array.prototype, false);
  });

  it('preserves Array shape, creates shallow copies, and does not mutate source', () => {
    const src = [3, 1, 2, 4, 5];
    const result = $(src).where((x) => x > 1).orderBy((x) => x).$;
    assert.deepEqual(result, [2, 3, 4, 5]);
    assert.deepEqual(src, [3, 1, 2, 4, 5]);
    assert.notEqual(result, src);

    const copy = $(src).$;
    assert.deepEqual(copy, src);
    assert.notEqual(copy, src);
  });

  it('lowers Array subclasses to plain Array and sparse arrays densely', () => {
    class CustomArray extends Array<number> {}
    const sub = new CustomArray(1, 2, 3);
    const out = $(sub).where((x) => x >= 2).$;
    assert.equal(Object.getPrototypeOf(out), Array.prototype);
    assert.deepEqual(out, [2, 3]);

    const sparse: Array<number | undefined> = [];
    sparse[0] = 1;
    sparse[2] = 3;
    assert.deepEqual($(sparse).$, [1, undefined, 3]);
  });

  it('observes live mutations between lift and lower and stops early on take/first', () => {
    const arr = [1, 2];
    const seq = $(arr).where((x) => x > 0);
    arr.push(3);
    assert.deepEqual(seq.$, [1, 2, 3]);

    let visited = 0;
    const taken = $([1, 2, 3, 4, 5, 6, 7])
      .where((x) => {
        visited++;
        return x % 2 === 1;
      })
      .take(2).$;
    assert.deepEqual(taken, [1, 3]);
    assert.equal(visited, 3);

    let firstVisited = 0;
    const found = $([10, 20, 30, 40]).first((x: number) => {
      firstVisited++;
      return x === 20;
    });
    assert.equal(found, 20);
    assert.equal(firstVisited, 2);
  });

  it('preserves String shape with code-point, code-unit, and grapheme units', () => {
    assert.equal($('h e l l o').where((c) => c !== ' ').$, 'hello');
    assert.equal($('привіт').select((c) => c.toUpperCase()).$, 'ПРИВІТ');
    assert.equal($('abc').reverse().$, 'cba');

    const withEmoji = 'a😀b';
    assert.equal($(withEmoji).count(), 3);
    assert.equal($(withEmoji).reverse().$, 'b😀a');
    assert.equal(asEnumerable(withEmoji, { unit: TextUnit.CodeUnit }).count(), 4);

    const combining = 'e\u0301x';
    assert.equal(asEnumerable(combining, { unit: TextUnit.Grapheme }).count(), 2);
    assert.equal(asEnumerable(combining, { unit: TextUnit.Grapheme }).reverse().$, 'xe\u0301');

    assert.deepEqual($('abc').as(Array).select((c) => c.codePointAt(0)!).$, [97, 98, 99]);
  });

  it('preserves Set, Map, Buffer, and all TypedArray shapes including Float16 and BigInt', () => {
    const setOut = $(new Set([1, 2, 3])).select((x) => x % 2).$;
    assert.ok(setOut instanceof Set);
    assert.deepEqual([...setOut], [1, 0]);

    const mapOut = $(new Map([['a', 1], ['b', 2]]))
      .where(([, v]) => v > 1)
      .select(([k, v]) => [k, v * 10] as const).$;
    assert.ok(mapOut instanceof Map);
    assert.deepEqual([...mapOut.entries()], [['b', 20]]);

    const f64 = new Float64Array([1, 2, 3]);
    const scaled = $(f64).select((x) => x * 1.5).$;
    assert.ok(scaled instanceof Float64Array);
    assert.deepEqual([...scaled], [1.5, 3, 4.5]);

    if (typeof Float16Array === 'function') {
      const f16 = new Float16Array([1, 2, 4]);
      const f16Out = $(f16).select((x) => x * 2).$;
      assert.ok(f16Out instanceof Float16Array);
      assert.deepEqual([...f16Out], [2, 4, 8]);
    }

    const bi = new BigInt64Array([1n, 2n, 3n]);
    const biOut = $(bi).select((x) => x * 10n).$;
    assert.ok(biOut instanceof BigInt64Array);
    assert.deepEqual([...biOut], [10n, 20n, 30n]);

    const shared = new Int32Array(new SharedArrayBuffer(12));
    shared.set([2, 4, 6]);
    const sharedLower = $(shared).select((x) => x + 1).$;
    assert.ok(sharedLower instanceof Int32Array);
    assert.ok(!(sharedLower.buffer instanceof SharedArrayBuffer));
    assert.deepEqual([...sharedLower], [3, 5, 7]);

    const explicitShared = $(shared).to(Int32Array, { shared: 'shared' });
    assert.ok(explicitShared.buffer instanceof SharedArrayBuffer);

    const buf = Buffer.from([1, 2, 3]);
    const bufOut = $(buf).select((b) => b + 10).$;
    assert.ok(Buffer.isBuffer(bufOut));
    assert.deepEqual([...bufOut], [11, 12, 13]);
  });

  it('throws ShapeViolationError on runtime Domain violations', () => {
    assert.throws(
      () => $('abc').select((() => 42) as unknown as (c: string) => string).$,
      ShapeViolationError,
    );
    assert.throws(
      () => $(new Map([['a', 1]])).select((() => 'oops') as unknown as (e: readonly [string, number]) => readonly [string, number]).$,
      ShapeViolationError,
    );
    assert.throws(
      () => $(new Float64Array([1])).select((() => 'bad') as unknown as (x: number) => number).$,
      ShapeViolationError,
    );
    assert.throws(
      () => $(new BigInt64Array([1n])).select((() => 1) as unknown as (x: bigint) => bigint).$,
      ShapeViolationError,
    );
  });

  it('preserves nested shapes for groupBy and chunk', () => {
    const strGroups = $('aabbc').groupBy((c) => c).$;
    assert.ok(strGroups instanceof Map);
    assert.equal(strGroups.get('a'), 'aa');
    assert.equal(strGroups.get('b'), 'bb');
    assert.equal(strGroups.get('c'), 'c');

    const strChunks = $('abcdefg').chunk(3).$;
    assert.deepEqual(strChunks, ['abc', 'def', 'g']);

    const arrGroups = $([1, 2, 3, 4]).groupBy((x) => (x % 2 === 0 ? 'even' : 'odd')).$;
    assert.deepEqual(arrGroups.get('even'), [2, 4]);
    assert.deepEqual(arrGroups.get('odd'), [1, 3]);
  });

  it('supports relational joins, ordering, distinctBy, countBy, aggregateBy, let, and Range', () => {
    const users = [
      { id: 1, name: 'Ann', city: 'Kyiv', age: 28 },
      { id: 2, name: 'Bob', city: 'Lviv', age: 22 },
      { id: 3, name: 'Cat', city: 'Kyiv', age: 35 },
    ];
    const orders = [
      { userId: 1, total: 100 },
      { userId: 1, total: 50 },
      { userId: 4, total: 200 },
    ];

    const joined = $(users).join(orders, (u) => u.id, (o) => o.userId, (u, o) => `${u.name}:${String(o.total)}`).$;
    assert.deepEqual(joined, ['Ann:100', 'Ann:50']);

    const left = $(users).leftJoin(orders, (u) => u.id, (o) => o.userId, (u, o) => `${u.name}:${o ? String(o.total) : 'none'}`).$;
    assert.deepEqual(left, ['Ann:100', 'Ann:50', 'Bob:none', 'Cat:none']);

    const right = $(users).rightJoin(orders, (u) => u.id, (o) => o.userId, (u, o) => `${u ? u.name : 'ghost'}:${String(o.total)}`).$;
    assert.deepEqual(right, ['Ann:100', 'Ann:50', 'ghost:200']);

    const ordered = $(users).orderBy((u) => u.city).thenByDescending((u) => u.age).select((u) => u.name).$;
    assert.deepEqual(ordered, ['Cat', 'Ann', 'Bob']);

    assert.equal($(users).orderBy((u) => u.age).first().name, 'Bob');
    assert.equal($(users).orderBy((u) => u.age).last().name, 'Cat');
    assert.equal($(users).orderBy((u) => u.age).elementAt(1).name, 'Ann');

    const withLet = $(users).let('senior', (u) => u.age >= 30).where((u) => u.senior).select((u) => u.name).$;
    assert.deepEqual(withLet, ['Cat']);

    assert.deepEqual([...$(users).countBy((u) => u.city).entries()], [['Kyiv', 2], ['Lviv', 1]]);
    assert.deepEqual(
      [...$(orders).aggregateBy((o) => o.userId, 0, (acc, o) => acc + o.total).entries()],
      [[1, 150], [4, 200]],
    );

    const caseInsensitive = {
      equals: (a: string, b: string) => a.toLowerCase() === b.toLowerCase(),
      hashCode: (v: string) => v.toLowerCase().length,
    };
    assert.deepEqual($(['Ann', 'ann', 'Bob']).distinct(caseInsensitive).$, ['Ann', 'Bob']);
    assert.deepEqual(Linq.range(5, 3).$, [5, 6, 7]);
    assert.deepEqual(Linq.repeat('x', 3).$, ['x', 'x', 'x']);
    assert.deepEqual(Linq.empty<number>().$, []);
    assert.deepEqual($(users).select((u) => u.name).index().$, [[0, 'Ann'], [1, 'Bob'], [2, 'Cat']]);
    assert.equal($(users).sum((u) => u.age), 85);
    assert.equal($(users).minBy((u) => u.age)?.name, 'Bob');
    assert.equal($(users).maxBy((u) => u.age)?.name, 'Cat');
    assert.deepEqual($([1, 2]).concat([3, 4]).$, [1, 2, 3, 4]);
    assert.deepEqual($([1, 2, 3, 4, 5]).skip(1).skip(1).take(3).take(2).$, [3, 4]);
    assert.equal($([1, 2, 3]).any((x: number) => x === 2), true);
    assert.equal($([1, 2, 3]).all((x) => x > 0), true);
    assert.equal($([1, 2, 3]).contains(3), true);
    assert.equal($([1, 2, 3]).reduce(0, (a, b) => a + b), 6);
  });

  it('keeps Iterator lazy, throws on reuse, skips draining in inspect, and serializes via toJSON', () => {
    let produced = 0;
    function* gen() {
      for (let i = 1; i <= 5; i++) {
        produced++;
        yield i;
      }
    }
    const seq = $(gen()).where((x) => x % 2 === 1);
    const inspected = inspect(seq);
    assert.match(inspected, /not inspected/);
    assert.equal(produced, 0);

    const lazyOut = seq.$;
    assert.equal(produced, 0);
    assert.equal(lazyOut.next().value, 1);
    assert.equal(produced, 1);
    assert.deepEqual([...lazyOut], [3, 5]);
    assert.throws(() => seq.toArray(), SequenceConsumedError);

    assert.equal(JSON.stringify($('abc').select((c) => c.toUpperCase())), '"ABC"');
    assert.equal(JSON.stringify($(new Map([['k', 1]]))), '[["k",1]]');
    assert.equal(JSON.stringify($([1, 2, 3]).where((x) => x > 1)), '[2,3]');
  });
});
