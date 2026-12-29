# Специфікація `packages/core/src/time/contracts.ts`

- **Role**: `Contract`

## Символи
### `TimerOptions`
Опції створення таймера (`unref?: boolean` для Node.js).
### `DelayOptions`
Опції `delay()` (`signal?: AbortSignal`, `timeProvider?: TimeProviderLike`).
### `ITimer`
Керований таймер із `change()`, `dispose()` та `[Symbol.dispose]()`.
### `TimeProviderLike`
Мінімальний структурний duck-typed контракт годинника без runtime-зв'язності між пакетами.
### `TimeProvider`
Повний контракт `TimeProvider` (`getUtcNow`, `getTimestamp`, `timestampFrequency`, `getElapsedTime`, `createTimer`, `delay`).
