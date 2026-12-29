# Модульна специфікація `packages/async/src/channels/` (`_module.spec.md`)

- **Origin**: `PreExisting`
- **InheritanceMode**: `StrictCanonical`
- **BoundedContext**: `System.Threading.Channels` поверх `RingBuffer` без WHATWG Web Streams overhead (`@nodelinq/async/channels`)

## [MEMORY & RUNTIME SPEC]
- Синхронний шлях `tryWrite`/`tryRead` без алокацій `Promise`.
- Підтримка всіх 4 режимів переповнення (`wait`, `dropOldest`, `dropNewest`, `dropWrite`) та `singleReader`/`singleWriter` оптимізації.
- `tryRead()` і `readAsync()` при вичитуванні останнього елемента закритого каналу негайно завершують `reader.completion` (`dotnet/runtime#123544`).
