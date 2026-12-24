# Модуль `samples/studio/src/db`

Ізольований in-memory SQLite WASM (`sql.js`) адаптер без `coi-serviceworker`.

## [MEMORY & RUNTIME SPEC]
- Runtime: Browser WebAssembly (`sql-wasm.wasm?url`)
- Memory: singleton `Database` у пам’яті на 5 000 рядків з індексом `idx_oe_status`
- File roles: `Adapter` (`sqlite-wasm.ts`)
