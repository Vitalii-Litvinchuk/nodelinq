# Специфікація поверхні `DataGrid` (`data-grid.ux.spec.md`)

- **Status**: `Active`
- **Scope**: Адаптивна віртуалізована таблиця / карткова сітка поверх `@nodelinq/grid` та Solid 2.0 у `samples/studio`

## 1. Semantic Region Tree та Priority Tiers (`P0–P3`)
- **`P0` (Primary Grid / Cards Region)**: `container: datagrid / inline-size`. На `>= 960px` — повний CSS Grid `role="grid"`; `640px–959px` — компактний табличний режим; `< 640px` — карткова сітка Subgrid `repeat(auto-fit, minmax(min(280px, 100%), 1fr))` із `role="list"`/`dl`.
- **`P0` (Ghost Row & Inline Editor)**: прозорий рядок створення на верхній позиції (ізольований від фільтра/сортування) + авторозмірне редагування `field-sizing: content`.
- **`P1` (Floating Selection & Staging Pill)**: контекстна панель масового видалення, `Undo`/`Redo` (`Ctrl+Z`/`Ctrl+Shift+Z`) та `Commit Changes` лише при наявності змін або виділення (`RecoveryPath` завжди доступний).
- **`P1` (Hover Preview Surface)**: неблокуючий `popover="hint"` (дебаунс `350ms` + `1ms` warm transfer + `safePolygon`), або `<dialog closedby="any">` для touch.
- **`P2` (Clipboard Paste Preview Dialog)**: `Ctrl+V` попередній перегляд маппінгу колонок, перемикач заголовка / `US`↔`EU` локалі та фільтр помилок / OWASP `CWE-1236`.

## 2. Surface Morphing & Focus Continuity
- Без JS `ResizeObserver` брейкпоінтів і без boolean-прапорців `isMobile`/`isCompact` у стані: трансформація `table <-> cards` відбувається через CSS Container Queries, а `@tanstack/virtual-core` адаптує `lanes` без втрати фокусу й брудних редагувань (`StagingOverlay`).
- WAI-ARIA: roving `tabindex` у клітинках, ручне перевпорядкування `Space` / `Alt+ArrowUp` / `Alt+ArrowDown` із `aria-live="polite"` (WCAG 2.5.7).
