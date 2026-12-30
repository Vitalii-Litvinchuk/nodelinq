# @nodelinq/core

[![npm version](https://img.shields.io/npm/v/@nodelinq/core?style=flat-square)](https://www.npmjs.com/package/@nodelinq/core)
[![npm downloads](https://img.shields.io/npm/dm/@nodelinq/core?style=flat-square)](https://www.npmjs.com/package/@nodelinq/core)
[![install size](https://packagephobia.com/badge?p=@nodelinq/core)](https://packagephobia.com/result?p=@nodelinq/core)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](https://github.com/Vitalii-Litvinchuk/nodelinq/blob/main/LICENSE)

Shape-preserving, lazy, zero-dependency LINQ for **Node.js 22+**, designed for native TypeScript type stripping (`erasableSyntaxOnly: true`). Includes a bundled [Agent Skill](https://github.com/Vitalii-Litvinchuk/nodelinq/blob/main/packages/core/skills/nodelinq-usage/SKILL.md) (`npx skills sync`).

## Highlights

- **Zero global mutation by default.** Import `$`, `asEnumerable`, or `Linq` from `@nodelinq/core` with full tree-shaking and zero side effects.
- **Opt-in `.$` and `.asEnumerable()` bridge.** Import `@nodelinq/core/bridge` once at application startup (or pass `--import @nodelinq/core/bridge`) to add exactly two named, non-enumerable properties to built-in collection prototypes.
- **Shape-preserving round-trips.** The first `.$` lifts a collection into a lazy `Seq<T, S>`; the second `.$` lowers it back into the **same collection type** without calling `.toArray()`.
- **Fused push execution.** Chained operators execute in a single pass with instant early exit on `take`, `first`, and `any`, without creating `{ value, done }` objects.
- **Lossy integer safeguards.** Integer `TypedArray` and `Buffer` shapes preserve native JavaScript semantics while emitting one-time dev-mode warnings (`NODELINQ_LOSSY_INTEGER`), IDE hover JSDoc, and explicit `.numeric(...)` policies.

## Quick Start

### 1. Core API (zero prototype changes)

```ts
import { $, asEnumerable, Linq, TextUnit } from '@nodelinq/core';

const evens = $([1, 2, 3, 4]).where((x) => x % 2 === 0).select((x) => x * 10).$;
// [20, 40] (number[])

const greeting = asEnumerable('e\u0301x', { unit: TextUnit.Grapheme }).reverse().$;
// 'xe\u0301' (string)

const range = Linq.range(10, 4).$;
// [10, 11, 12, 13]
```

### 2. Opt-in Bridge (`@nodelinq/core/bridge`)

> **Library authors:** never import `@nodelinq/core/bridge` inside a reusable package. Only the application entry point should opt into global prototype extensions.

```ts
import '@nodelinq/core/bridge';

const active = users.$.where((u) => u.active).orderBy((u) => u.name).$;        // User[]
const clean  = 'h e l l o'.$.where((c) => c !== ' ').$;                        // 'hello'
const scaled = new Float64Array([1, 2, 3]).$.select((p) => p * 1.2).$;         // Float64Array
const cities = userSet.$.select((u) => u.city).$;                              // Set<string>
const adults = byId.$.where(([, u]) => u.age >= 18).$;                         // Map<string, User>
const groups = 'aabbc'.$.groupBy((c) => c).$;                                  // Map { 'a' => 'aa', 'b' => 'bb', 'c' => 'c' }
const chunks = 'abcdefg'.$.chunk(3).$;                                         // ['abc', 'def', 'g']
const codes  = 'abc'.$.as(Array).select((c) => c.codePointAt(0)!).$;           // [97, 98, 99]
const uniq   = [3, 1, 3].$.to(Set);                                            // Set { 3, 1 }
```

Or enable it without changing source imports:

```bash
node --import @nodelinq/core/bridge app.ts
```

If another dependency already declares `.$` on `Array`, use the fallback entry point:

```ts
import '@nodelinq/core/bridge-linq';
[1, 2, 3].linq.where((x) => x > 1).linq;
```

## Supported Shapes

| Source | Lowered by second `.$` | Notes |
| :--- | :--- | :--- |
| `Array` / `readonly Array` / subclass / sparse | Plain `Array` (PACKED) | Live view until lowered; holes read as `undefined` |
| `string` | `string` | Default unit: `code-point`; `code-unit` / `grapheme` via `asEnumerable({ unit })` |
| `Set` / `ReadonlySet` | `Set` | `select` deduplicates according to set semantics |
| `Map` / `ReadonlyMap` | `Map` | Elements are `[key, value]` entries |
| 12 numeric `TypedArray`s (`Int8`…`Float64`, `Float16`, `Uint8Clamped`) | Same `TypedArray` | `SharedArrayBuffer` views lower to normal buffers unless `.to(Ctor, { shared: 'shared' })` |
| `BigInt64Array` / `BigUint64Array` | Same `TypedArray` | Domain constrained to `bigint` |
| Node.js `Buffer` | `Buffer` | Preserves `Buffer` prototype |
| `Iterator` / generator | Lazy `IteratorObject` | Single-use; re-iteration throws `SequenceConsumedError` |

## Explicit Numeric Policies (Integer Shapes)

Integer `TypedArray`s and `Buffer` follow native truncation/wrap semantics by default, emitting `NODELINQ_LOSSY_INTEGER` once per call site outside `NODE_ENV=production`. Silence the warning and state intent explicitly with `.numeric(policy)`:

```ts
ints.$.select((x) => x * 1.5).numeric('round').$;
bytes.$.select((x) => x + 100).numeric('clamp').$;
ints.$.select((x) => x * 1.5).numeric('throw').$; // throws NumericLossError on loss
```

Available policies: `'native' | 'truncate' | 'round' | 'floor' | 'ceil' | 'clamp' | 'throw'`.

For narrow floating-point targets (`Float32Array`, `Float16Array`), pass `{ strictFloat: 'warn' | 'ignore' }` to `.to()` (emits `NODELINQ_LOSSY_FLOAT` in dev mode on overflow/underflow without mutating bits):

```ts
floats.$.to(Float32Array, { strictFloat: 'warn' });
```

Disable dev warnings globally via Node's standard flag:

```bash
node --disable-warning=NODELINQ_LOSSY_INTEGER --disable-warning=NODELINQ_LOSSY_FLOAT app.ts
```

## Autonomous Subpath Primitives (Tree-Shakeable)

Import directly without pulling the LINQ pipeline (`0` bytes retained when unused):

```ts
import { createRingBuffer } from '@nodelinq/core/collections/ring-buffer';
import { createPriorityQueue } from '@nodelinq/core/collections/priority-queue';
import { createFrozenDictionary, createFrozenSet } from '@nodelinq/core/collections/frozen';
import {
  createByteSearchValues,
  createCharSearchValues,
  createStringSearchValues,
} from '@nodelinq/core/search/values';
import { getSystemTimeProvider, delay } from '@nodelinq/core/time';
import { createFakeTimeProvider } from '@nodelinq/core/time/testing';
```

## Bridge Safety

- Adds only non-enumerable, configurable **named** properties (`asEnumerable` and `$` or `linq`).
- Never modifies indexed properties, `Symbol.iterator`, `constructor`, or `Symbol.species`, keeping V8 protectors intact.
- Never overwrites existing non-nodelinq properties (warns by default; set `NODELINQ_STRICT=1` to throw).
- Includes setter shadowing so `arr.$ = metadata` creates an own property cleanly.
- Detects conflicting installed versions via `Symbol.for('nodelinq.bridge')`.
- For reactive proxies (Vue, MobX, Immer), unwrap first when processing large collections (`toRaw(arr).$`).

## Verification

```bash
npm test
npm run bench
```

## License

MIT
