import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  $,
  asEnumerable,
  Linq,
  NumericPolicy,
  SequenceConsumedError,
  TextUnit,
} from '../src/core/index.ts';

describe('Linq.range() and Linq.repeat() safe-integer bounds', () => {
  it('handles valid boundary ranges including zero-count and crossing zero', () => {
    assert.deepEqual(Linq.range(0, 0).$, []);
    assert.deepEqual(Linq.range(-5, 0).$, []);
    assert.deepEqual(Linq.range(Number.MAX_SAFE_INTEGER, 0).$, []);
    assert.deepEqual(Linq.range(Number.MIN_SAFE_INTEGER, 0).$, []);
    assert.deepEqual(Linq.range(Number.MAX_SAFE_INTEGER, 1).$, [Number.MAX_SAFE_INTEGER]);
    assert.deepEqual(
      Linq.range(Number.MAX_SAFE_INTEGER - 2, 3).$,
      [Number.MAX_SAFE_INTEGER - 2, Number.MAX_SAFE_INTEGER - 1, Number.MAX_SAFE_INTEGER],
    );
    assert.deepEqual(Linq.range(-3, 7).$, [-3, -2, -1, 0, 1, 2, 3]);
    assert.equal(Object.is(Linq.range(-0, 2).$[0], 0), true);
  });

  it('rejects non-safe-integer start, count, and overflowing ranges with RangeError', () => {
    const badStarts = [1.5, -0.1, Number.NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1, Number.MIN_SAFE_INTEGER - 1];
    for (const s of badStarts) {
      assert.throws(() => Linq.range(s, 1), RangeError, `Expected RangeError for start=${String(s)}`);
    }

    const badCounts = [-1, 1.5, 2.9, Number.NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1];
    for (const c of badCounts) {
      assert.throws(() => Linq.range(0, c), RangeError, `Expected RangeError for count=${String(c)}`);
    }

    assert.throws(() => Linq.range(Number.MAX_SAFE_INTEGER - 1, 3), RangeError);
    assert.throws(() => Linq.range(Number.MAX_SAFE_INTEGER - 1, 4), RangeError);
    assert.throws(() => Linq.range(Number.MAX_SAFE_INTEGER, 2), RangeError);
    assert.throws(() => Linq.range(10, Number.MAX_SAFE_INTEGER), RangeError);
  });

  it('stays lazy on huge ranges with early termination', () => {
    const taken = Linq.range(0, 1_000_000_000).take(3).$;
    assert.deepEqual(taken, [0, 1, 2]);
  });

  it('validates Linq.repeat() count strictly as a non-negative safe integer', () => {
    const obj = { id: 1 };
    assert.deepEqual(Linq.repeat(obj, 0).$, []);
    const repeated = Linq.repeat(obj, 3).$;
    assert.equal(repeated.length, 3);
    assert.equal(repeated[0], obj);
    assert.equal(repeated[2], obj);

    for (const bad of [-1, 0.5, 2.9, Number.NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      assert.throws(() => Linq.repeat('x', bad), RangeError, `Expected RangeError for repeat count=${String(bad)}`);
    }
  });
});

describe('skip(), take(), and chunk() edge cases', () => {
  it('handles NaN, negative, zero, fractional, and Infinity counts predictably', () => {
    const src = [1, 2, 3, 4];
    assert.deepEqual($(src).skip(Number.NaN).$, [1, 2, 3, 4]);
    assert.deepEqual($(src).skip(-5).$, [1, 2, 3, 4]);
    assert.deepEqual($(src).skip(-0).$, [1, 2, 3, 4]);
    assert.deepEqual($(src).skip(0).$, [1, 2, 3, 4]);
    assert.deepEqual($(src).skip(1.9).$, [2, 3, 4]);
    assert.deepEqual($(src).skip(Infinity).$, []);

    assert.deepEqual($(src).take(Number.NaN).$, []);
    assert.deepEqual($(src).take(-5).$, []);
    assert.deepEqual($(src).take(-0).$, []);
    assert.deepEqual($(src).take(0).$, []);
    assert.deepEqual($(src).take(2.9).$, [1, 2]);
    assert.deepEqual($(src).take(Infinity).$, [1, 2, 3, 4]);

    let produced = 0;
    function* gen() {
      produced++;
      yield 1;
    }
    assert.deepEqual($(gen()).take(0).toArray(), []);
    assert.equal(produced, 0);
  });

  it('rejects invalid chunk sizes', () => {
    for (const bad of [0, -1, 1.5, Number.NaN, Infinity]) {
      assert.throws(() => $([1, 2, 3]).chunk(bad), RangeError);
    }
  });
});

describe('NaN Policy A (Math.min/Math.max) and total ordering', () => {
  it('returns NaN from min() and max() regardless of NaN position', () => {
    const cases: readonly (readonly number[])[] = [
      [Number.NaN],
      [Number.NaN, 1, 2],
      [1, Number.NaN, 2],
      [1, 2, Number.NaN],
      [-Infinity, Number.NaN, Infinity],
      [Number.NaN, Number.NaN],
    ];
    for (const c of cases) {
      assert.equal(Number.isNaN($(c).min()), true, `min failed for ${String(c)}`);
      assert.equal(Number.isNaN($(c).max()), true, `max failed for ${String(c)}`);
      assert.equal(Number.isNaN($(c).min((x) => x)), true, `min(sel) failed for ${String(c)}`);
      assert.equal(Number.isNaN($(c).max((x) => x)), true, `max(sel) failed for ${String(c)}`);
    }
    assert.equal($([] as number[]).min(), undefined);
    assert.equal($([] as number[]).max(), undefined);
    assert.equal($([-Infinity, -0, +0, Infinity]).min(), -Infinity);
    assert.equal($([-Infinity, -0, +0, Infinity]).max(), Infinity);
  });

  it('returns the first NaN-key item in minBy() and maxBy() without custom comparer', () => {
    const nanFirst = { id: 'nan-1', v: Number.NaN };
    const nanSecond = { id: 'nan-2', v: Number.NaN };
    const one = { id: 'one', v: 1 };
    const two = { id: 'two', v: 2 };

    assert.equal($([nanFirst, one, two, nanSecond]).minBy((x) => x.v), nanFirst);
    assert.equal($([one, nanFirst, two, nanSecond]).minBy((x) => x.v), nanFirst);
    assert.equal($([one, two, nanFirst, nanSecond]).minBy((x) => x.v), nanFirst);

    assert.equal($([nanFirst, one, two, nanSecond]).maxBy((x) => x.v), nanFirst);
    assert.equal($([one, nanFirst, two, nanSecond]).maxBy((x) => x.v), nanFirst);
    assert.equal($([one, two, nanFirst, nanSecond]).maxBy((x) => x.v), nanFirst);

    // Custom comparer stays completely under caller control.
    const ignoreNaNComparer = (a: number, b: number): number => {
      if (Number.isNaN(a) && Number.isNaN(b)) {
        return 0;
      }
      if (Number.isNaN(a)) {
        return 1;
      }
      if (Number.isNaN(b)) {
        return -1;
      }
      return a - b;
    };
    assert.equal($([nanFirst, one, two]).minBy((x) => x.v, ignoreNaNComparer), one);
  });

  it('exits early on NaN while still marking single-use iterators consumed', () => {
    let calls = 0;
    function* gen() {
      calls++;
      yield 1;
      calls++;
      yield Number.NaN;
      calls++;
      yield 2;
    }
    const seq = $(gen());
    assert.equal(Number.isNaN(seq.min()), true);
    assert.equal(calls, 2);
    assert.throws(() => seq.toArray(), SequenceConsumedError);
  });

  it('maintains strict weak ordering and stability with NaN, null, undefined, and infinities', () => {
    const items = [
      { id: 1, k: Number.NaN },
      { id: 2, k: 3 },
      { id: 3, k: null },
      { id: 4, k: undefined },
      { id: 5, k: -Infinity },
      { id: 6, k: 0 },
      { id: 7, k: 1 },
      { id: 8, k: Infinity },
      { id: 9, k: Number.NaN },
    ];
    const asc = $(items).orderBy((x) => x.k).select((x) => x.id).$;
    const desc = $(items).orderByDescending((x) => x.k).select((x) => x.id).$;

    // NaN entries sort consistently at the end in asc and remain stable relative to each other.
    assert.deepEqual(asc.slice(-2), [1, 9]);
    // In descending order, NaN entries sort first and remain stable relative to each other.
    assert.deepEqual(desc.slice(0, 2), [1, 9]);
    assert.equal($(items).orderBy((x) => x.k).elementAt(0)?.id, 3);
    assert.equal($(items).orderBy((x) => x.k).last()?.id, 9);
  });
});

describe('Non-mutating strictFloat diagnostics (warnings only, bitwise identical data)', () => {
  it('never alters float output bits between warn, ignore, and default modes', async () => {
    const warnings: string[] = [];
    const onWarning = (w: Error & { code?: string }): void => {
      if (w.code === 'NODELINQ_LOSSY_FLOAT') {
        warnings.push(w.message);
      }
    };
    process.on('warning', onWarning);
    try {
      const inputs = [1, 1e100, -1e100, 1e-100, Number.NaN, Infinity, -0, 1 / 3];
      const def = $(new Float32Array(inputs)).to(Float32Array);
      const ignored = $(new Float32Array(inputs)).to(Float32Array, { strictFloat: 'ignore' });
      const warned = $(new Float32Array([1]))
        .selectMany(() => inputs)
        .to(Float32Array, { strictFloat: 'warn' });

      await new Promise<void>((r) => setImmediate(r));

      assert.deepEqual(new Uint8Array(warned.buffer), new Uint8Array(def.buffer));
      assert.deepEqual(new Uint8Array(ignored.buffer), new Uint8Array(def.buffer));
      assert.equal(warnings.length, 1);
      assert.match(warnings[0]!, /Float32Array/);
      assert.match(warnings[0]!, /overflows/);
    } finally {
      process.off('warning', onWarning);
    }
  });

  it('detects Float32Array underflow-to-zero and Float16Array overflow without mutating data', async () => {
    const warnings: string[] = [];
    const onWarning = (w: Error & { code?: string }): void => {
      if (w.code === 'NODELINQ_LOSSY_FLOAT') {
        warnings.push(w.message);
      }
    };
    process.on('warning', onWarning);
    try {
      const under = $([1e-50]).to(Float32Array, { strictFloat: 'warn' });
      const f64 = $([1e100]).to(Float64Array, { strictFloat: 'warn' });
      assert.equal(under[0], 0);
      assert.equal(f64[0], 1e100);

      if (typeof Float16Array === 'function') {
        const f16 = $([1e5]).to(Float16Array, { strictFloat: 'warn' });
        assert.equal(f16[0], Infinity);
      }

      // Suppressed explicitly with strictFloat: 'ignore'
      const prevDebug = process.env.NODELINQ_DEBUG;
      process.env.NODELINQ_DEBUG = '1';
      try {
        $([1e100]).to(Float32Array, { strictFloat: 'ignore' });
      } finally {
        if (prevDebug === undefined) {
          delete process.env.NODELINQ_DEBUG;
        } else {
          process.env.NODELINQ_DEBUG = prevDebug;
        }
      }

      await new Promise<void>((r) => setImmediate(r));
      assert.ok(warnings.some((m) => m.includes('underflows')));
      if (typeof Float16Array === 'function') {
        assert.ok(warnings.some((m) => m.includes('Float16Array')));
      }
      assert.equal(warnings.some((m) => m.includes('Float64Array')), false);
    } finally {
      process.off('warning', onWarning);
    }
  });

  it('stays silent on Float32Array warnings when NODE_ENV=production and strictFloat is omitted', async () => {
    const warnings: string[] = [];
    const onWarning = (w: Error & { code?: string }): void => {
      if (w.code === 'NODELINQ_LOSSY_FLOAT') {
        warnings.push(w.message);
      }
    };
    const prevEnv = process.env.NODE_ENV;
    const prevDebug = process.env.NODELINQ_DEBUG;
    process.env.NODE_ENV = 'production';
    delete process.env.NODELINQ_DEBUG;
    process.on('warning', onWarning);
    try {
      $([1e100]).to(Float32Array);
      await new Promise<void>((r) => setImmediate(r));
      assert.equal(warnings.length, 0);
    } finally {
      process.off('warning', onWarning);
      if (prevEnv === undefined) {
        delete process.env.NODE_ENV;
      } else {
        process.env.NODE_ENV = prevEnv;
      }
      if (prevDebug !== undefined) {
        process.env.NODELINQ_DEBUG = prevDebug;
      }
    }
  });
});

describe('Push vs Pull parity, fuzzing, full Shape Matrix, and exception safety', () => {
  it('matches push and pull execution across 200 deterministic random pipelines', () => {
    let seed = 0x5eed2026;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };

    const dataset = Array.from({ length: 24 }, (_, i) => i - 6);
    for (let trial = 0; trial < 200; trial++) {
      let pushSeq = $(dataset);
      let pullSeq = $(dataset);
      const ops = 1 + Math.floor(rand() * 4);
      for (let s = 0; s < ops; s++) {
        const pick = Math.floor(rand() * 7);
        if (pick === 0) {
          const mod = 2 + Math.floor(rand() * 3);
          pushSeq = pushSeq.where((x) => x % mod !== 0);
          pullSeq = pullSeq.where((x) => x % mod !== 0);
        } else if (pick === 1) {
          const k = 1 + Math.floor(rand() * 4);
          pushSeq = pushSeq.select((x) => x * k + 1);
          pullSeq = pullSeq.select((x) => x * k + 1);
        } else if (pick === 2) {
          const n = Math.floor(rand() * 6);
          pushSeq = pushSeq.skip(n);
          pullSeq = pullSeq.skip(n);
        } else if (pick === 3) {
          const n = Math.floor(rand() * 10);
          pushSeq = pushSeq.take(n);
          pullSeq = pullSeq.take(n);
        } else if (pick === 4) {
          pushSeq = pushSeq.distinct();
          pullSeq = pullSeq.distinct();
        } else if (pick === 5) {
          pushSeq = pushSeq.reverse();
          pullSeq = pullSeq.reverse();
        } else {
          pushSeq = pushSeq.orderBy((x) => x);
          pullSeq = pullSeq.orderBy((x) => x);
        }
      }
      assert.deepEqual([...pullSeq], pushSeq.toArray(), `Push/Pull mismatch on trial ${String(trial)}`);
    }
  });

  it('preserves subarray offsets, all built-in TypedArrays, grapheme strings, and NumericPolicy opt-in', () => {
    const raw = new Int16Array([10, 20, 30, 40, 50]);
    const view = raw.subarray(1, 4);
    const out = $(view).select((x) => x + 1).$;
    assert.ok(out instanceof Int16Array);
    assert.deepEqual([...out], [21, 31, 41]);
    assert.deepEqual([...raw], [10, 20, 30, 40, 50]);

    const typedCtors = [
      Int8Array,
      Uint8Array,
      Uint8ClampedArray,
      Int16Array,
      Uint16Array,
      Int32Array,
      Uint32Array,
      Float32Array,
      Float64Array,
    ] as const;
    for (const Ctor of typedCtors) {
      const inst = new Ctor([1, 2, 3]);
      const res = $(inst).where((x) => x >= 2).$;
      assert.ok(res instanceof Ctor, `Expected instance of ${Ctor.name}`);
      assert.deepEqual([...res], [2, 3]);
    }

    assert.equal(asEnumerable('a🇺🇦b', { unit: TextUnit.Grapheme }).reverse().$, 'b🇺🇦a');
    assert.deepEqual([...$(new Uint8Array([1, 2])).select((x) => x * 1.5).numeric(NumericPolicy.Round).$], [2, 3]);
  });

  it('keeps reusable sources intact after callback exceptions and marks single-use iterators consumed', () => {
    const reusable = [1, 2, 3];
    assert.throws(() => {
      $(reusable).select((x) => {
        if (x === 2) {
          throw new Error('boom');
        }
        return x;
      }).$;
    }, /boom/);
    assert.deepEqual($(reusable).$, [1, 2, 3]);

    function* gen() {
      yield 1;
      yield 2;
      yield 3;
    }
    const single = $(gen());
    assert.throws(() => {
      single.select((x) => {
        if (x === 2) {
          throw new Error('boom-gen');
        }
        return x;
      }).toArray();
    }, /boom-gen/);
    assert.throws(() => single.toArray(), SequenceConsumedError);
  });

  it('leaves all global prototypes untouched on default @nodelinq/core import', () => {
    for (const proto of [
      Array.prototype,
      String.prototype,
      Set.prototype,
      Map.prototype,
      Uint8Array.prototype,
      Int32Array.prototype,
      Float32Array.prototype,
      BigInt64Array.prototype,
      Buffer.prototype,
    ]) {
      assert.equal('$' in proto, false);
      assert.equal('asEnumerable' in proto, false);
      assert.equal('linq' in proto, false);
    }
  });
});
