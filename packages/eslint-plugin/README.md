# @nodelinq/eslint-plugin

[![npm version](https://img.shields.io/npm/v/@nodelinq/eslint-plugin?style=flat-square)](https://www.npmjs.com/package/@nodelinq/eslint-plugin)
[![npm downloads](https://img.shields.io/npm/dm/@nodelinq/eslint-plugin?style=flat-square)](https://www.npmjs.com/package/@nodelinq/eslint-plugin)
[![install size](https://packagephobia.com/badge?p=@nodelinq/eslint-plugin)](https://packagephobia.com/result?p=@nodelinq/eslint-plugin)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](https://github.com/Vitalii-Litvinchuk/nodelinq/blob/main/LICENSE)

ESLint v9+ (Flat Config) and Oxlint JS plugin providing the `lossy-integer-conversion` rule for [`@nodelinq/core`](https://www.npmjs.com/package/@nodelinq/core) pipelines.

## Usage (ESLint Flat Config)

```ts
import nodelinq from '@nodelinq/eslint-plugin';

export default [
  nodelinq.configs.recommended, // 'warn'
  // or nodelinq.configs.strict // 'error'
];
```

## Rule: `@nodelinq/lossy-integer-conversion`

Warns when a `select`, `selectMany`, or `zip` projection targeting an integer `TypedArray` or `Buffer` shape may truncate fractional values or overflow target bounds.

- **Typed mode**: uses `typescript-eslint` `parserServices` when available.
- **Untyped heuristic mode**: tracks `new IntXXArray(...)`, `Buffer.from/alloc(...)`, `.as(...)`, `.to(...)`, and local `const` bindings (works in plain JS and Oxlint JS plugins).
- **No silent autofix**: provides four explicit ESLint Suggestions (`.numeric('truncate' | 'round' | 'clamp' | 'throw')`).

### Options

```jsonc
{
  "strictOverflow": false,      // warn on +, -, * integer arithmetic even without fractional literals
  "strictFloat": false,         // also check Float32Array and Float16Array
  "untypedHeuristics": "on"     // 'on' | 'off'
}
```
