# @nodelinq/eslint-plugin

[![npm version](https://img.shields.io/npm/v/@nodelinq/eslint-plugin?style=flat-square)](https://www.npmjs.com/package/@nodelinq/eslint-plugin)
[![npm downloads](https://img.shields.io/npm/dm/@nodelinq/eslint-plugin?style=flat-square)](https://www.npmjs.com/package/@nodelinq/eslint-plugin)
[![install size](https://packagephobia.com/badge?p=@nodelinq/eslint-plugin)](https://packagephobia.com/result?p=@nodelinq/eslint-plugin)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](https://github.com/Vitalii-Litvinchuk/nodelinq/blob/main/LICENSE)

ESLint v9+ / v10 (Flat Config) and Oxlint JS plugin providing **18 rules** across numeric conversions, Data Grid DI pipelines, tree-shaking subpaths, explicit disposal, and async primitives. Includes a browser-safe `@nodelinq/eslint-plugin/browser` entry point.

## Usage (ESLint Flat Config)

```ts
import nodelinq from '@nodelinq/eslint-plugin';

export default [
  nodelinq.configs.recommended,          // core + Wave 5 warnings
  // nodelinq.configs.strict,            // same rules as errors + no-null-proto-hot-path
  // nodelinq.configs['strict-type-checked'], // adds type-aware no-floating-disposable
  // nodelinq.configs['tree-shaking'],   // prefer-subpath-import + no-null-proto-hot-path
  // nodelinq.configs.grid,              // 8 Data Grid DI & render-safety rules
];
```

For browser playgrounds (no Node-only dependencies):

```ts
import nodelinqBrowser from '@nodelinq/eslint-plugin/browser';
```

## Rules (18)

### Numeric & Float Safety
- **`@nodelinq/lossy-integer-conversion`**: warns when `select`, `selectMany`, or `zip` targeting an integer `TypedArray` or `Buffer` may truncate or overflow. Supports `typescript-eslint` `parserServices` and untyped heuristics (Oxlint compatible); provides four explicit `.numeric(...)` ESLint Suggestions.
  Options:
  ```jsonc
  {
    "strictOverflow": false,      // warn on +, -, * integer arithmetic even without fractional literals
    "strictFloat": false,         // also check Float32Array and Float16Array
    "untypedHeuristics": "on"     // 'on' | 'off'
  }
  ```
- **`@nodelinq/lossy-float-conversion`**: warns when `.to(Float16Array | Float32Array)` omits `{ strictFloat: 'warn' | 'ignore' }` (Suggestions only, zero silent autofix).

### Subpath, V8 & Disposal Safety
- **`@nodelinq/prefer-subpath-import`** (autofixable): flags root imports for autonomous primitives in favor of `@nodelinq/core/*`, `@nodelinq/async/*`, `@nodelinq/parallel/*`, `@nodelinq/live/*`.
- **`@nodelinq/no-null-proto-hot-path`**: forbids `Object.create(null)` / `__proto__` on hot paths (allows `new Proxy(Object.create(null), ...)`).
- **`@nodelinq/no-escaped-using`**: prevents returning or escaping `using` bindings outside their lexical block.
- **`@nodelinq/no-floating-disposable`** (type-aware): flags ignored `Disposable` / `AsyncDisposable` handles.

### Async Primitives Safety
- **`@nodelinq/periodictimer-require-signal`**: ensures `createPeriodicTimer` loops accept cancellation (`AbortSignal` / `using` / `dispose`).
- **`@nodelinq/channel-require-complete`**: ensures bounded/unbounded `ChannelWriter` producers signal completion (`complete` / `tryComplete`).
- **`@nodelinq/resilience-pipeline-order`**: flags suboptimal strategy orderings in `createResiliencePipeline([...])` (e.g. `timeout` inside `retry`).
- **`@nodelinq/dataflow-filtered-link-null-target`**: requires `nullTarget` or unbounded drop handling when `linkTo(target, opts, predicate)` filters messages.

### Data Grid DI & Render Safety (`nodelinq.configs.grid`)
- **`@nodelinq/pipeline-stage-order`**, **`@nodelinq/require-mandatory-stages`**, **`@nodelinq/no-brand-forgery`**, **`@nodelinq/di-contract-sealed-output`**: enforce Typestate Read/Write stage order, mandatory stages, and sealed DI outputs.
- **`@nodelinq/no-mutation-in-render-callback`**, **`@nodelinq/no-direct-store-bypass`**, **`@nodelinq/no-unsafe-clipboard-html`**, **`@nodelinq/no-unwrapped-proxy-in-linq`**: prevent render-time mutations, store/staging bypasses, unsafe clipboard HTML sinks, and reactive proxies passed directly into `$()`.
