# Специфікація `packages/core/src/time/browser.ts`

- **Role**: `Adapter`

## Символи
### `getSystemTimeProvider`
Лінива pure-фабрика браузерного `TimeProvider` (`0` імпортів `node:*`).
### `delay`
Асинхронна затримка поверх системного або переданого `TimeProviderLike`.
### `cachedBrowserProvider`
Лінивий кеш-інстанс браузерного провайдера часу.
### `DISPOSE_SYMBOL`
Реекспорт pure-символу `Symbol.dispose`.
### `ASYNC_DISPOSE_SYMBOL`
Реекспорт pure-символу `Symbol.asyncDispose`.
