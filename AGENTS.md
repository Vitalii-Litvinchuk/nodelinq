# AGENTS.md — NodeLINQ Repository Rules

## Commands

- Build all packages (`dist/`): `npm run build`
- Type-check all 7 `tsconfig` profiles (includes negative `@ts-expect-error` tests): `npm run typecheck`
- Run all unit & integration tests (Node.js 24+ native type stripping): `npm test`
- Verify published tarball allowlists: `npm run pack:check`

## Non-Negotiable Constraints

- **Node.js `>= 24.0.0` & `erasableSyntaxOnly: true`**: never use TypeScript `enum`, constructor parameter properties, or runtime `namespace`.
- **Zero prototype mutation by default**: `@nodelinq/core`, `@nodelinq/async`, and `@nodelinq/parallel` root exports must never patch built-in prototypes. Prototype extensions live only in opt-in `./bridge` and `./bridge-linq` entry points, and reusable libraries must never import `/bridge`.
- **V8 protector invariants**: bridges may only define non-enumerable, configurable named properties (`asEnumerable`, `$`, `linq`). Never touch indexed properties, `Symbol.iterator`, `constructor`, or `Symbol.species`, and never extend `Array`.
- **No cyclic workspace dependencies**: `@nodelinq/core` has `0` runtime dependencies. `@nodelinq/async` and `@nodelinq/parallel` attach `.asAsync()` / `.asParallel()` one-way via `defineSequenceMethod` in `./register`.
- **Tarball & Git hygiene**: never add `postinstall` scripts; never include `docs/`, `src/`, `tests/`, or `type-tests/` in package `"files"`; never track `docs/factory/` in Git.
- **Language**: all source code, JSDoc, error messages, tests, skills, and READMEs must be written in English.
