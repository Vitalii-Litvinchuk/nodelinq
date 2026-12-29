# Специфікація `packages/core/src/time/shared.ts`

- **Role**: `Adapter`

## Символи
### `MAX_TIMEOUT_MS`
Максимальний 32-бітний інтервал `setTimeout` (`0x7fffffff`, ~24.8 доби).
### `TimerHandle`
Внутрішній інтерфейс нативного дескриптора таймера.
### `createNativeTimer`
Створює `ITimer` із сегментацією довгих затримок > `0x7fffffff` та гарантованим звільненням ресурсу.
### `createProviderDelay`
Реалізує `delay()` поверх `TimeProviderLike.createTimer()` із прибиранням слухача `AbortSignal` у `finally`.
### `attachDisposeMethod`
Прив’язує `[DISPOSE_SYMBOL]` без top-level побічних ефектів та `using`.
