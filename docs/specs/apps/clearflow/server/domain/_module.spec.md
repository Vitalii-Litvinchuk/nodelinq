# Модуль `apps/clearflow/server/domain`

[MEMORY & RUNTIME SPEC]
- **Середовище**: чисті `Atom`-и (0 I/O, 0 `Atom -> Atom` ланцюжків)
- **Пам'ять**: O(1) `RingBuffer`, `FrozenDictionary`/`FrozenSet`, 4-арна `PriorityQueue`, bitset/Aho-Corasick `SearchValues`

## Контракти та DI-топологія
Чиста доменна логіка ClearFlow, яку координують `server/pipeline/*` та `server/adapters/*`.
