# Специфікація `packages/async/src/timers/contracts.ts`

- **Role**: `Contract`

## Символи
### `PeriodicTimerOptions`
Налаштування `createPeriodicTimer` (`timeProvider`, `unref`).
### `PeriodicTimer`
Контракт періодичного таймера (.NET 6/8) із мутабельним `period`, `waitForNextTickAsync(signal?)`, `dispose()` та `[Symbol.dispose]()`.
