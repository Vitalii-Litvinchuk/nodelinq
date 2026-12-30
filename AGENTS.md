# AGENTS.md — NodeLINQ Repository Rules

## Commands

- Build all packages (`dist/`): `npm run build`
- Type-check all 11 `tsconfig` profiles (includes negative `@ts-expect-error` tests): `npm run typecheck`
- Run all unit & integration tests (Node.js 22+ native type stripping): `npm test`
- Verify version parity & root-file coverage across all workspace packages: `npm run check:workspace`
- Verify tree-shaking, `publint --strict`, `attw`, Zero-Retention, and bundle budgets: `npm run verify:tree-shaking`
- Install local Git hooks (`.githooks/pre-commit`, `.githooks/pre-push`): `npm run hooks:install`
- Verify published tarball allowlists: `npm run pack:check`

## Non-Negotiable Constraints

- **Node.js `>= 22.0.0` & `erasableSyntaxOnly: true`**: never use TypeScript `enum`, constructor parameter properties, runtime `namespace`, or `using` syntax inside `packages/*/src/`.
- **Zero prototype mutation by default**: `@nodelinq/core`, `@nodelinq/async`, `@nodelinq/parallel`, `@nodelinq/queryable`, `@nodelinq/live`, and `@nodelinq/grid` root exports must never patch built-in prototypes. Prototype extensions live only in opt-in `./bridge` and `./bridge-linq` entry points, and reusable libraries must never import `/bridge`.
- **V8 protector invariants**: bridges may only define non-enumerable, configurable named properties (`asEnumerable`, `$`, `linq`). Never touch indexed properties, `Symbol.iterator`, `constructor`, or `Symbol.species`, and never extend `Array`.
- **No cyclic workspace dependencies**: `@nodelinq/core` and `@nodelinq/eslint-plugin` have `0` runtime dependencies. `@nodelinq/async` and `@nodelinq/parallel` attach `.asAsync()` / `.asParallel()` one-way via `defineSequenceMethod` in `./register`. `@nodelinq/queryable`, `@nodelinq/live`, and `@nodelinq/grid` depend only on `@nodelinq/core`.
- **Uniform package versions & root-file sync**: all `packages/*` versions and internal `@nodelinq/*` deps must match root `package.json`, and every new package must be registered in `scripts/build-packages.mjs`, `scripts/verify-tarballs.mjs`, `.github/workflows/release.yml`, root `package.json`, `README.md`, `context7.json`, and `llms.txt` (enforced by `.githooks/` and CI via `npm run check:workspace`).
- **Tarball & Git hygiene**: never add `postinstall` scripts; never include `docs/`, `src/`, `tests/`, or `type-tests/` in package `"files"`; never track `docs/factory/` or `.context_cache/` in Git; keep `docs/decisions/DR-*.md` synced with `@decision DR-XXX` code anchors.
- **Language**: all source code, JSDoc, error messages, tests, skills, and READMEs must be written in English.
