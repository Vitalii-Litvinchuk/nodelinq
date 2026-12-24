# Contributing to NodeLINQ

Thank you for contributing to the `@nodelinq/*` ecosystem.

## Prerequisites

- **Node.js `>= 24.0.0`** (native TypeScript type stripping enabled)
- **npm `>= 11.15.0`**

## Setup & Verification

```bash
npm ci --ignore-scripts
npm run hooks:install
npm run check:workspace
npm run build
npm run typecheck
npm test
npm run pack:check
```

## Engineering Rules

1. **Zero prototype pollution in core.** `@nodelinq/core`, `@nodelinq/async`, and `@nodelinq/parallel` default exports must never mutate built-in prototypes (`Array.prototype`, `String.prototype`, `Readable.prototype`, etc.). Prototype extensions live exclusively in opt-in `./bridge` and `./bridge-linq` subpaths.
2. **V8 protector safety.** Bridges may only define non-enumerable, configurable **named** properties (`asEnumerable`, `$`, `linq`). Never touch indexed properties, `Symbol.iterator`, `constructor`, or `Symbol.species`, and never subclass `Array`.
3. **`erasableSyntaxOnly: true`.** Do not use TypeScript `enum`, constructor parameter properties, or runtime `namespace`.
4. **English-only source & docs.** Keep all source code, JSDoc, error messages, tests, skills, and Markdown documentation in English.
5. **Clean tarballs.** Every package uses a strict `"files"` allowlist (`dist`, plus `skills` in `@nodelinq/core`). Internal repository `docs/` and `tests/` must never ship to npm.
