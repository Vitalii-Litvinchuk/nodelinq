import '../src/bridge/bridge-linq.ts';

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type Assert<T extends true> = T;

const nums = [1, 2, 3].linq.where((x) => x > 1).$;
export type _Nums = Assert<Equal<typeof nums, number[]>>;

const str = 'abc'.linq.select((c) => c.toUpperCase()).$;
export type _Str = Assert<Equal<typeof str, string>>;

// @ts-expect-error -- String shape rejects non-string projection
'abc'.linq.select(() => 42);
