# Специфікація `packages/core/src/time/testing/fake-time-provider.ts`

- **Role**: `Adapter`

## Символи
### `FakeTimerRecord`
Внутрішній запис запланованого фейкового таймера.
### `FakeTimeProvider`
Інтерфейс детермінованого тестового провайдера часу (`advance`, `advanceAsync`, `setUtcNow`, `adjustTime`, `autoAdvanceAmount`, `activeTimerCount`).
### `createFakeTimeProvider`
Pure-фабрика `FakeTimeProvider` для тестів таймерів, лімітерів та ретраїв без затримок ОС.
### `FakeTimeProviderImpl`
Внутрішня реалізація `FakeTimeProvider` з підтримкою повторних періодичних таймерів і скасування.
