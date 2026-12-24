# UX Конституція `samples/studio` (`UX_SYSTEM.spec.md`)

- **Status**: `Active`
- **Scope**: Лінійна 6-крокова вітрина пакетів `@nodelinq/*` (`Core` → `Async` → `Queryable` → `Live` → `Parallel` → `ESLint`)

## 1. Container-First `SpaceClasses` та `ContextBudget`
| SpaceClass | Ширина контейнера | Макс. одночасних панелей | Навігація вкладок |
| :--- | :--- | :---: | :--- |
| `Compact` | `< 640px` | `1` | Горизонтальна прокручувана смуга (`tablist`) із `ArrowLeft`/`ArrowRight` |
| `Medium` | `640px – 1023px` | `2` | Смуга кроків `1–6` зверху, стековані картки `Контроли → Результат → Код` |
| `Expanded` | `1024px – 1279px` | `2` | Сітка `7:5` (контролі + таблиця / живий код і метрики) |
| `ExtraLarge` | `>= 1280px` | `3` | Сітка `7:5` з комфортною мірою тексту `<= 70ch` і вільною правою панеллю коду |

- Без boolean-прапорців `isMobile` / `isCompact` у логіці стану: компонування керується виключно CSS container/media Envelope.
- Кількість верхньорівневих landmarks: `<= 4` (`header`, `nav[aria-label="Packages"]`, `main`, `footer`).

## 2. Priority Tiers (`P0–P3`) та `RecoveryPath`
- **`P0` (Critical, ніколи не приховується)**: назва активного пакета, головний інтерактивний контрол сценарію, живий результат (таблиця / вивід) і головна метрика (`ms` / кількість рядків).
- **`P1` (Operational, може стискатися)**: згенерований код / SQL / `EXPLAIN QUERY PLAN` (на `Compact` переходить нижче результату з явним скролом і кнопкою копіювання).
- **`P2` (Supporting)**: пояснення «Коли обирати / Коли уникати» (короткі рядки над/під сценою).
- **`P3` (Deep)**: команди для Node 24 CLI (`npm run demo:node`).

## 3. Multi-Modality & Focus Continuity
- `Keyboard`: повна підтримка `role="tablist"` (`ArrowLeft`, `ArrowRight`, `Home`, `End`, `Enter`), видимі `:focus-visible` контури.
- `Pointer` & `Touch`: мінімальний тач-таргет `>= 40px` для вкладок і кнопок дій.
- `Assistive`: `aria-selected`, `aria-controls`, `aria-live="polite"` на статусі завантаження/аборту та помилках.
- Зміна вкладки синхронізується через `window.location.hash` (`#core`..`#eslint`), зберігаючи Back/Forward історію без втрати HTTP `200` на GitHub Pages.
