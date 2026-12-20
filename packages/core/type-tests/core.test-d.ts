import { $, asEnumerable, Linq, TextUnit } from '../src/core/index.ts';

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type Assert<T extends true> = T;

// Core profile must NOT augment built-in prototypes.
const plainArr = [1, 2, 3];
// @ts-expect-error -- .$ must not exist without importing @nodelinq/core/bridge
const _shouldFail = plainArr.$;
void _shouldFail;

// Positive shape preservation checks via core API.
const arrOut = $([1, 2, 3]).where((x) => x > 1).select((x) => String(x)).$;
export type _ArrCheck = Assert<Equal<typeof arrOut, string[]>>;

const roArr: readonly number[] = [1, 2, 3];
const roOut = $(roArr).where((x) => x > 1).$;
export type _RoArrCheck = Assert<Equal<typeof roOut, readonly number[]>>;

const strOut = asEnumerable('abc', { unit: TextUnit.Grapheme }).select((c) => c.toUpperCase()).$;
export type _StrCheck = Assert<Equal<typeof strOut, string>>;

const setOut = $(new Set([1, 2])).select((x) => String(x)).$;
export type _SetCheck = Assert<Equal<typeof setOut, Set<string>>>;

const mapOut = $(new Map([['a', 1]])).select(([k, v]) => [k, v * 2]).$;
export type _MapCheck = Assert<Equal<typeof mapOut, Map<string, number>>>;

const f64Out = $(new Float64Array([1, 2])).select((x) => x * 1.5).$;
export type _F64Check = Assert<Equal<typeof f64Out, Float64Array<ArrayBuffer>>>;

const biOut = $(new BigInt64Array([1n, 2n])).select((x) => x + 1n).$;
export type _BiCheck = Assert<Equal<typeof biOut, BigInt64Array<ArrayBuffer>>>;

const bufOut = $(Buffer.from([1, 2])).select((x) => x + 1).$;
export type _BufCheck = Assert<Equal<typeof bufOut, Buffer>>;

const rangeOut = Linq.range(0, 5).$;
export type _RangeCheck = Assert<Equal<typeof rangeOut, number[]>>;

// Nested shapes.
const strGroups = $('aabbc').groupBy((c) => c).$;
export type _StrGroupCheck = Assert<Equal<typeof strGroups, Map<string, string>>>;

const strChunks = $('abcdef').chunk(2).$;
export type _StrChunkCheck = Assert<Equal<typeof strChunks, string[]>>;

// Negative domain checks via core API.
// @ts-expect-error -- String shape rejects non-string projection
$('abc').select(() => 123);

// @ts-expect-error -- Numeric TypedArray rejects string projection
$(new Int32Array([1])).select(() => 'nope');

// @ts-expect-error -- BigInt64Array rejects number projection
$(new BigInt64Array([1n])).select(() => 1);

// @ts-expect-error -- Map shape rejects non-tuple projection
$(new Map([['a', 1]])).select(([k]) => k);

// @ts-expect-error -- Buffer shape rejects non-number projection
$(Buffer.from([1])).select(() => 'bad');

// @ts-expect-error -- index() requires .as(Array) on String shape
$('abc').index();

// @ts-expect-error -- let() requires .as(Array) on String shape
$('abc').let('k', () => 1);

// Allowed after explicit .as(Array).
const codes = $('abc').as(Array).select((c) => c.codePointAt(0)!).$;
export type _CodesCheck = Assert<Equal<typeof codes, number[]>>;
