# Shapes, Domains & Numeric Policies Reference

## Shape Catalog (`Seq<T, S>` & `AsyncSeq<T, S>`)

| Source | Element Domain (`Domain<S>`) | Closing `.$` Output | Notes |
| :--- | :--- | :--- | :--- |
| `T[]` / subclass / sparse | `unknown` (any) | `T[]` (PACKED) | Live view until lowered; holes read as `undefined` |
| `readonly T[]` | `unknown` (any) | `readonly T[]` | Preserves `readonly` at compile time |
| `string` | `string` | `string` | Default unit: `'code-point'`; `'code-unit'` or `'grapheme'` via `asEnumerable(str, { unit })` |
| `Set<T>` / `ReadonlySet<T>` | `unknown` (any) | `Set<T>` / `ReadonlySet<T>` | `select` deduplicates per set semantics |
| `Map<K, V>` / `ReadonlyMap<K, V>` | `readonly [unknown, unknown]` | `Map<K2, V2>` | Call `.as(Array)` before projecting to non-tuple scalars |
| `Int8/16/32Array`, `Uint8/16/32Array`, `Uint8ClampedArray` | `number` | Same `TypedArray` | Emits one-time dev warning `NODELINQ_LOSSY_INTEGER` on fractional/overflow values unless `.numeric(policy)` is set |
| `Float16Array`, `Float32Array`, `Float64Array` | `number` | Same `TypedArray` | Full floating-point domain |
| `BigInt64Array`, `BigUint64Array` | `bigint` | Same `TypedArray` | Rejects `number` projections at compile time and runtime |
| Node.js `Buffer` | `number` (`0..255`) | `Buffer` | Preserves `Buffer` prototype + integer lossy checks |
| `Iterator` / generator | `unknown` (any) | Lazy `IteratorObject<T>` | Single-use; second pass throws `SequenceConsumedError` |
| `AsyncIterable` (`@nodelinq/async`) | `unknown` (any) | Lazy `AsyncIterableIterator<T>` | Synchronous `.$` (no `await` required to obtain iterator) |
| `stream.Readable` (`@nodelinq/async`) | `unknown` (any) | New `stream.Readable` | Preserves `objectMode` & `highWaterMark`; destroys source on early `.take()` |
| Sync `Seq<T, S>.asAsync()` | Same as `S` | `Promise<Lower<S, T>>` | Preserves original sync shape `S` across async stages |

## Nested Shapes

- `seq.groupBy(keyFn).$` -> `Map<K, Lower<S, T>>` (e.g. `$('aabbc').groupBy(c => c).$` -> `Map { 'a' => 'aa', 'b' => 'bb', 'c' => 'c' }`)
- `seq.chunk(size).$` -> `Lower<S, T>[]` (e.g. `$('abcdefg').chunk(3).$` -> `['abc', 'def', 'g']`)

## `.numeric(policy)` Policies for Integer Shapes

| Policy | Behavior | Emits Warning? |
| :--- | :--- | :--- |
| `'native'` (default) | JS TypedArray truncation + modulo wrap | Yes (dev mode + ESLint rule) |
| `'truncate'` | Explicit native truncation + modulo wrap | No |
| `'round'` / `'floor'` / `'ceil'` | Explicit rounding before write | No |
| `'clamp'` | `Math.round` + clamp into `[min, max]` (no wrap-around) | No |
| `'throw'` | Throws `NumericLossError` on first non-integer or out-of-range value | No |
