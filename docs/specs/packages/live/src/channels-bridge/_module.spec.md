# Модульна специфікація `packages/live/src/channels-bridge/` (`_module.spec.md`)

- **Origin**: `PreExisting`
- **InheritanceMode**: `StrictCanonical`
- **BoundedContext**: Структурний міст `@nodelinq/live/channels-bridge` без runtime-залежності на `@nodelinq/async`

## [MEMORY & RUNTIME SPEC]
- Споживає будь-який `ReadableChannelLike<T>` (`AsyncIterable<T>` + опційний `tryRead()`).
- Коли канал має буферизовані елементи, `tryRead()` синхронно вичитує весь пакет у `collection.batch(...)` без зайвих кадрів рендеру.
- Підтримує `coalesceRaf` (браузер) і `coalesceMs` (Node.js) та чисту відписку через `dispose()` / `AbortSignal`.
