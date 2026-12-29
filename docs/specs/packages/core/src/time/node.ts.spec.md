# Специфікація `packages/core/src/time/node.ts`

- **Role**: `Adapter`

## Символи
### `getSystemTimeProvider`
Лінива pure-фабрика Node.js `TimeProvider` із підтримкою `{ unref: true }`.
### `delay`
Асинхронна затримка поверх системного або переданого `TimeProviderLike`.
### `cachedNodeProvider`
Лінивий кеш-інстанс Node.js провайдера часу.
### `DISPOSE_SYMBOL`
Реекспорт pure-символу `Symbol.dispose`.
### `ASYNC_DISPOSE_SYMBOL`
Реекспорт pure-символу `Symbol.asyncDispose`.
