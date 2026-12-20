# Модуль `packages/async/src`

## [MEMORY & RUNTIME SPEC]
- **Allocations**: Внутрішній мікробатчований протокол (`batchSize = 64`) + синхронний `isThenable` fast-path без зайвих `await`.
- **Resource safety**: `Symbol.asyncDispose`, гарантований `return()` / `readable.destroy()` при ранньому виході або помилці.
- **Role**: `BatchedAsyncSequence`, `NodeStreamSequence`, опціональний `./bridge` (`%AsyncIteratorPrototype%`, `Readable.prototype`).
