# NodeLINQ Studio (`samples/studio`)

A clean, linear 6-step browser showcase for the entire **`@nodelinq/*`** ecosystem built with **Solid 2.0**, **Vite 8**, and in-memory **SQLite WASM (`sql.js`)** — zero `coi-serviceworker` reloads and ready for static hosting on **GitHub Pages**.

## Steps

1. **Core (`@nodelinq/core`)**: shape preservation (`Array`, `String`, `Set`, `Map`, `Int32Array`, `Float32Array`), `.numeric()`, `strictFloat`, and fused pipeline vs `Array.prototype`.
2. **Async (`@nodelinq/async`)**: `asyncFromBatches()` cursor streaming with early `take(N)` and `AbortSignal`, plus optional `fakeapi.dev` catalog fetch with offline fallback.
3. **Queryable (`@nodelinq/queryable`)**: live `sqlite`/`postgres` SQL compilation, Kysely & Drizzle structural adapter traces, and real execution inside in-memory `sql.js` with `EXPLAIN QUERY PLAN`.
4. **Live (`@nodelinq/live`)**: 5,000-order `createLiveCollection` + `createLiveParam` + Top-15 view via a thin Solid 2.0 `useLiveView()` hook, comparing incremental patches vs full `@nodelinq/core` recompute.
5. **Parallel (`@nodelinq/parallel`)**: browser Web Worker preview + native Node.js 24 `worker_threads` / `SharedArrayBuffer` CLI demo.
6. **ESLint (`@nodelinq/eslint-plugin`)**: interactive Before/After inspection for `lossy-integer-conversion` and `lossy-float-conversion` + live ESLint v10 `Linter` CLI demo.

## Commands

```bash
# Build root workspace packages first (if not already built)
npm run build

# Install studio dependencies
npm --prefix samples/studio install

# Local dev server
npm --prefix samples/studio run dev

# Type-check & production build
npm --prefix samples/studio run typecheck
npm --prefix samples/studio run build

# GitHub Pages subpath build test
VITE_BASE=/nodelinq/ npm --prefix samples/studio run build

# Real Node.js 24 demo for @nodelinq/parallel & @nodelinq/eslint-plugin
npm --prefix samples/studio run demo:node
```

## GitHub Pages Setup

In your repository settings go to **Settings → Pages → Build and deployment → Source: GitHub Actions**. Pushing changes in `samples/studio/**` or `packages/**` (or manually triggering `.github/workflows/deploy-pages.yml`) builds and publishes `samples/studio/dist/` under `/<repo>/` using hash navigation (`#core`..`#eslint`).
