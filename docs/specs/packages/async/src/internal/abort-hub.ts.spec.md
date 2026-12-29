# Специфікація `packages/async/src/internal/abort-hub.ts`

- **Role**: `Adapter`

## Символи
### `AbortHub`
Внутрішній контейнер активних підписників одного `AbortSignal`.
### `hubRegistry`
`WeakMap<AbortSignal, AbortHub>` із нульовим утриманням після GC.
### `subscribeAbort`
Реєструє одноразовий колбек на `AbortSignal` через єдиний спільний слухач і повертає функцію відписки.
