# Специфікація `samples/studio/src/grid/use-grid-dnd.ts`

- **Role**: `Adapter`

## Символи
### `GridDndControllerOptions`
Конфігурація DnD-контролера (`rows`, `onReorder`, `onAnnounce`, `getScrollElement`).
### `GridDndController`
Набір обробників подій HTML5 DnD, клавіатурного перевпорядкування (`Space`/`Alt+Arrow`) та стану `activeDragId`/`dropTarget`.
### `createGridDndController`
Реалізує віртуалізований HTML5 DnD із делегованим `dragover`, `rAF` autoscroll, `Escape`/`pointermove` safety-net та O(1) дробовими ключами.

### `RowOrigin`
Походження рядка гріда (`ghost` | `real`).
