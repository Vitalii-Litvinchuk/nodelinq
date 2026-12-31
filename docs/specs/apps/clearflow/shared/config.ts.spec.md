# Специфікація `apps/clearflow/shared/config.ts`

- **Role**: `Config`

### `OrderStatus`
Закритий набір статусів замовлення (`pending`, `approved`, `review`, `flagged`, `blocked`, `settled`).

### `OrderStatusKind`
Об'єднання значень `OrderStatus`.

### `TriageDecision`
Закритий набір рішень оператора (`approve`, `reject`, `escalate`, `hold`).

### `TriageDecisionKind`
Об'єднання значень `TriageDecision`.

### `FaultMode`
Режими ін'єкції збоїв локального Partner Gateway.

### `FaultModeKind`
Об'єднання значень `FaultMode`.

### `TrafficScenario`
Сценарії навантаження для симулятора трафіку.

### `TrafficScenarioKind`
Об'єднання значень `TrafficScenario`.

### `CLEARFLOW_DEFAULTS`
Числові ліміти каналів, rate limiter, resilience, SLA та батчинг-інтервалів.

### `SANCTIONED_COUNTRIES`
Заморожений список санкційних країн для `FrozenSet`.

### `ALLOWED_CURRENCIES`
Дозволені валюти транзакцій.

### `HIGH_RISK_BIN_PREFIXES`
Префікси карт високого ризику для `FrozenSet`.

### `BLOCKED_NOTE_TERMS`
Фрази антифроду для Aho-Corasick `SearchValues`.

### `TOXIC_BYTE_MARKERS`
Заборонені байтові маркери для Wasm SIMD v128 сканування.

### `MERCHANT_FEE_BPS`
Тарифи мерчантів у базисних пунктах для `FrozenDictionary`.

### `FX_TO_USD`
Базові курси конвертації валют у USD для `FrozenDictionary`.

### `CustomerTier`
Закрита множина рівнів клієнта (`standard` | `vip`).

### `CustomerTierKind`
Тип значення `CustomerTier`.

### `AuthVerdict`
Закрита множина результату авторизації партнера (`authorized` | `declined`).

### `AuthVerdictKind`
Тип значення `AuthVerdict`.

### `ExecutionSource`
Джерело виконання авторизації (`partner` | `local-fallback`).

### `ExecutionSourceKind`
Тип значення `ExecutionSource`.

### `ScanVerdict`
Результат сканування сирих байтів (`clean` | `blocked`).

### `ScanVerdictKind`
Тип значення `ScanVerdict`.

### `SimdStatus`
Стан Wasm SIMD прискорення (`active` | `scalar-fallback`).

### `SimdStatusKind`
Тип значення `SimdStatus`.

### `WorkerExecutionMode`
Режим виконання скорингу (`worker-threads` | `inline`).

### `WorkerExecutionModeKind`
Тип значення `WorkerExecutionMode`.

### `SeedMode`
Режим початкового заповнення БД (`seed-initial` | `empty`).

### `SeedModeKind`
Тип значення `SeedMode`.

### `IngestMode`
Режим прийому замовлень (`single` | `bulk`).

### `IngestModeKind`
Тип значення `IngestMode`.

### `EnqueueStatus`
Результат постановки в чергу конвеєра (`accepted` | `rejected`).

### `EnqueueStatusKind`
Тип значення `EnqueueStatus`.

### `OutcomeStatus`
Узагальнений результат операції збереження (`ok` | `failed`).

### `OutcomeStatusKind`
Тип значення `OutcomeStatus`.

### `RequestPhase`
Стан виконання асинхронної дії UI (`idle` | `busy`).

### `RequestPhaseKind`
Тип значення `RequestPhase`.

### `HistoryAvailability`
Доступність операцій історії Undo/Redo (`available` | `unavailable`).

### `HistoryAvailabilityKind`
Тип значення `HistoryAvailability`.

### `RebalanceAdvice`
Ознака потреби перебалансування base-62 індексів (`required` | `not-needed`).

### `RebalanceAdviceKind`
Тип значення `RebalanceAdvice`.

### `StaticServeResult`
Результат роздачі статичного файлу (`served` | `not-found`).

### `StaticServeResultKind`
Тип значення `StaticServeResult`.
