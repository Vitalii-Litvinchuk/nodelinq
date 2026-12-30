# Компас проєкту (`PROJECT_COMPASS.md`)

- **Project**: `nodelinq`
- **CompassStatus**: `Active`
- **PrimaryUserAndWorkflow**: `JS/TS Node.js 22+ and browser developers using shape-preserving lazy LINQ pipelines, autonomous zero-retention .NET primitives, SQL query pushdown, incremental live views, and headless Data Grid state without default prototype mutation`

## 1. Мета та Задумка Проєкту (North Star)
Відкритий 7-пакетний монорепозиторій `@nodelinq/*` (`core`, `async`, `parallel`, `queryable`, `live`, `grid`, `eslint-plugin`) із вітриною `samples/studio` та бенчмарками `samples/orms` для **Node.js >= 22.0.0** і браузерів (`erasableSyntaxOnly: true`). Ядро поєднує типозберігаючий конвеєр `Seq<T, S>` (`$` / `asEnumerable`), ізольовані subpath-примітиви Waves 1–5 (`RingBuffer`, `PriorityQueue`, `FrozenDictionary`/`Set`, `SearchValues`, `TimeProvider`/`FakeTimeProvider`, `Channels`, `PeriodicTimer`, `RateLimiting`, `Resilience`, `Dataflow`, Wasm SIMD `search-simd`, статичні ESM `dataflow-workers`) і статичний ESLint/Oxlint контроль без жодних runtime-залежностей ядра.

## 2. Наскрізні Політики Адаптивності та Контролю Користувача
- **Нульова неявна мутація**: кореневі експорти не чіпають прототипи JS; мости (`./bridge`, `./bridge-linq`, `./register`) вмикаються строго opt-in.
- **Збереження форми та явність кастів**: форма колекції зберігається через `.to()` / `.as()` / другий `.$`, одиниця тексту перемикається явно через `{ unit }`.
- **Чесна числова діагностика**: втрата точності в цілих і вузьких float-формах сигналізується dev-попередженнями (`NODELINQ_LOSSY_INTEGER`, `strictFloat`) або `.numeric('throw')` без прихованого спотворення даних.
- **Гранулярний tree-shaking**: автономні підшляхи гарантують `0` байт Zero-Retention, умови `node`/`browser` і `0` байт міжпакетної зв'язності через структурні duck-type контракти.

## 3. Спільні Опорні Механізми та Шви Перевикористання (Platform Seams)
| Seam | Canonical Path / Contract | Consumers | Safe Default |
| :--- | :--- | :--- | :--- |
| Core Contracts & Shapes | `packages/core/src/contracts/linq.types.ts` | Усі 7 `@nodelinq/*` пакетів | `erasableSyntaxOnly: true` |
| Time & Disposal Seam | `packages/core/src/time/{contracts.ts,node.ts,browser.ts}` (`TimeProviderLike`, `DISPOSE_SYMBOL`) | `async/timers`, `async/rate-limiting`, `async/resilience`, `live/channels-bridge`, `parallel/dataflow-workers` | Лінивий `getSystemTimeProvider()`, `FakeTimeProvider` карантинний |
| Collections & Search | `packages/core/src/{collections,search}/**` (`RingBuffer`, `PriorityQueue`, `Frozen*`, `SearchValues`) | `async/channels`, `async/rate-limiting`, `async/dataflow`, `parallel/search-simd` | V8 fast-properties (`Object.setPrototypeOf`), 0 `Object.create(null)` на гарячих шляхах |
| Async Primitives & 2PC | `packages/async/src/{channels,timers,rate-limiting,resilience,dataflow}/**` | Користувачі, `live/channels-bridge`, `parallel/dataflow-workers` | WeakMap `AbortHub`, static ESM / 0 `eval`, node/browser split |
| SQL Pushdown & Live | `packages/queryable/src/**`, `packages/live/src/**` | `samples/orms`, `samples/studio`, `packages/grid` | Zero native deps, parameterized SQL, B-Tree O(log N) deltas |
| Headless Grid & UI Studio | `packages/grid/src/**`, `samples/studio/src/**` | `samples/studio`, `@nodelinq/eslint-plugin` (`configs.grid`) | Sealed DI Read/Write pipeline, `StagingOverlay` |
| Static & Bundle Gates | `packages/eslint-plugin/src/**`, `scripts/{verify-tree-shaking.mjs,check-sensitive-invariants.mjs}` | CI, `.githooks/*` | `publint --strict`, `attw`, Zero-Retention 23 entry points |

## 4. Заборонені Компроміси (Анти-мусорні Червоні Лінії)
- Не змінювати прототипи в кореневих експортах (`@nodelinq/grid` взагалі без мостів).
- Не порушувати V8-протектори (`Symbol.iterator`, `Symbol.species`, `constructor`, індексні властивості) та не наслідувати `Array`.
- Не використовувати `enum`, `namespace`, parameter properties або синтаксис `using` всередині `packages/*/src/` (`tslib` заборонено).
- Не повертати `eval: true` або `new Function()` у `dataflow-workers`, `search-simd` чи браузерні точки входу.
- Не трекати `docs/factory/` чи `.context_cache/` у Git та не включати `src/`, `tests/`, `docs/` в опубліковані npm тарболи.

## 5. Журнал Ключових Напрямкових Рішень та Змін Курсу
- **2026-12-19**: Затверджено ядро `@nodelinq/core` (v2.1): Constrained shape-preserving `.$`, opt-in `./bridge`, `.numeric(...)`.
- **2026-12-24**: Додано монорепозиторій (`async`, `parallel`, `queryable`, `live`, `grid`, `eslint-plugin`) та вітрину `samples/studio` (Solid 2.0 + Vite 8 + `sql.js`).
- **2026-12-29**: Понижено мін-таргет до Node.js `>= 22.0.0`, завершено Waves 1–5 автономних .NET-примітивів (`v0.4.0`) із `publint`/`attw`/Zero-Retention гейтом.
- **2026-12-30**: Синхронізовано потік репозиторію з `dark-factory` v3.0.0 (3-Plane AgentRoot, Decision Records `DR-001..DR-004`, BaselineSnapshot, pre-commit для всіх 7 пакетів).
