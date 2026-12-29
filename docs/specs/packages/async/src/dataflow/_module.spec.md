# Модульна специфікація `packages/async/src/dataflow/` (`_module.spec.md`)

- **Origin**: `PreExisting`
- **InheritanceMode**: `StrictCanonical`
- **BoundedContext**: TPL-стильовий конвеєр потоків даних (`@nodelinq/async/dataflow`) із 9 автономними блоками та 2PC-резервуванням

## [MEMORY & RUNTIME SPEC]
- Черги вхідних і вихідних повідомлень працюють поверх `RingBuffer` (0 `Array.shift()`).
- Нежадібні (`greedy: false`) блоки `JoinBlock` і `BatchBlock` використовують двофазний протокол (`offerMessage -> 'postponed'`, `reserveMessage`, `consumeMessage`, `releaseReservation`) без взаємних блокувань.
- Кожен блок є окремою `/* @__NO_SIDE_EFFECTS__ */` фабрикою для гранулярного tree-shaking.
