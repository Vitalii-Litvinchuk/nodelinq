# Специфікація `packages/parallel/src/search-simd/simd-module.ts`

- **Role**: `Adapter`

## Символи
### `getSimdModule`
Лінива компіляція Wasm SIMD v128 модуля без top-level await.
### `validateStartIndex`
Валідує межі `startIndex` перед пошуком по буферу.
### `createSimdByteSearchValues`
Асинхронна фабрика байтового `SimdByteSearchValues` із Wasm v128 `i8x16.swizzle` та JS fallback.
