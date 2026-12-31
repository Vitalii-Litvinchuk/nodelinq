# Специфікація `apps/clearflow/web/src/components/TriageGrid.tsx`

- **Role**: `CompositionRoot`

### `TriageGrid`
Таблиця та адаптивні картки замовлень із вкладками статусів, пошуком, фільтрами за країною й ризиком, сортуванням колонок, масовими діями (`Approve selected` / `Block selected`), інлайн-зміною статусу, відкриттям деталей замовлення та баром незбережених змін (`Save Changes` / `Undo` / `Redo` / `Discard`). Без `tabindex` на контейнері та без `⋮⋮` drag-ручок.

### `OrderTabFilter`
Фільтр вкладок черги замовлень (`needs-review` | `high-risk` | `approved` | `blocked` | `all`).

### `SortField`
Поле сортування таблиці замовлень.

### `SortDirection`
Напрямок сортування (`asc` | `desc`).

### `TriageGridProps`
Пропси таблиці замовлень.
