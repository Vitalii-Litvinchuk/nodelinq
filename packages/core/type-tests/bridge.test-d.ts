import type { IntegerTypedSeq } from '../src/contracts/linq.types.ts';
import '../src/bridge/bridge.ts';

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type Assert<T extends true> = T;

const nums = [1, 2, 3].$.where((x) => x > 1).orderBy((x) => x).$;
export type _Nums = Assert<Equal<typeof nums, number[]>>;

const ro: readonly string[] = ['a', 'b'] as const;
const roOut = ro.$.select((s) => s.length).$;
export type _Ro = Assert<Equal<typeof roOut, readonly number[]>>;

const str = 'hello'.$.where((c) => c !== ' ').$;
export type _Str = Assert<Equal<typeof str, string>>;

const setOut = new Set([1, 2, 3]).$.select((x) => x % 2).$;
export type _Set = Assert<Equal<typeof setOut, Set<number>>>;

const roSet: ReadonlySet<number> = new Set([1, 2]);
const roSetOut = roSet.$.select((x) => String(x)).$;
export type _RoSet = Assert<Equal<typeof roSetOut, ReadonlySet<string>>>;

const mapOut = new Map([['a', 1]]).$.select(([k, v]) => [k, v * 2]).$;
export type _Map = Assert<Equal<typeof mapOut, Map<string, number>>>;

const roMap: ReadonlyMap<string, number> = new Map([['a', 1]]);
const roMapOut = roMap.$.select(([k, v]) => [k, String(v)]).$;
export type _RoMap = Assert<Equal<typeof roMapOut, ReadonlyMap<string, string>>>;

const i32Seq = new Int32Array([1, 2]).$;
export type _I32IsInteger = Assert<typeof i32Seq extends IntegerTypedSeq<number, Int32Array<ArrayBuffer>> ? true : false>;

const f16Out = new Float16Array([1, 2]).$.select((x) => x * 2).$;
export type _F16 = Assert<Equal<typeof f16Out, Float16Array<ArrayBuffer>>>;

const f32Out = new Float32Array([1, 2]).$.select((x) => x * 2).$;
export type _F32 = Assert<Equal<typeof f32Out, Float32Array<ArrayBuffer>>>;

const f64Out = new Float64Array([1, 2]).$.select((x) => x * 2).$;
export type _F64 = Assert<Equal<typeof f64Out, Float64Array<ArrayBuffer>>>;

const bufOut = Buffer.from([1, 2]).$.select((x) => x + 1).$;
export type _Buf = Assert<Equal<typeof bufOut, Buffer<ArrayBuffer>>>;

const biOut = new BigInt64Array([1n]).$.select((x) => x + 1n).$;
export type _Bi = Assert<Equal<typeof biOut, BigInt64Array<ArrayBuffer>>>;

function* gen(): Generator<number> {
  yield 1;
}
const iterOut = gen().$.where((x) => x > 0).$;
export type _Iter = Assert<Equal<typeof iterOut, IteratorObject<number, undefined, unknown>>>;

// Negative checks via bridge.
// @ts-expect-error -- String shape rejects number projection
'abc'.$.select(() => 1);
// @ts-expect-error -- Int32Array rejects string projection
new Int32Array([1]).$.select(() => 'x');
// @ts-expect-error -- BigInt64Array rejects number projection
new BigInt64Array([1n]).$.select(() => 2);
// @ts-expect-error -- Map rejects non-tuple projection
new Map([['a', 1]]).$.select(([k]) => k);
// @ts-expect-error -- index() rejected on String shape
'abc'.$.index();
// @ts-expect-error -- let() rejected on String shape
'abc'.$.let('x', () => 1);
