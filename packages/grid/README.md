# `@nodelinq/grid`

Deterministic headless DI Data Grid kernel for `@nodelinq/*` and Solid.js 2.0:

- **Typestate + Branded Read/Write Pipelines**: prevents misordered stages (`Sanitizer -> Validator -> Batcher`) at compile time and verifies dynamic arrays at runtime via `seal()`.
- **Unit-of-Work StagingOverlay**: cell-level `{ before, after }` deltas, inverse-command Undo/Redo, partial `207 Multi-Status` tracking, and cell-level rebase.
- **Base-62 Fractional Indexing**: O(1) drag-and-drop rank updates compatible with `@nodelinq/live`.
- **Smart `Ctrl+V` Parser**: JSON/NDJSON, Google Sheets & Excel HTML (`DOMParser` + `data-sheets-value`), RFC 4180 CSV/TSV, OWASP CWE-1236 detection, locale coercion, and Standard Schema v1 validation.
