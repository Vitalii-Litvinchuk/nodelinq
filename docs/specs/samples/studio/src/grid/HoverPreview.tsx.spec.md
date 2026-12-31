# Специфікація `samples/studio/src/grid/HoverPreview.tsx`

- **Role**: `CompositionRoot`

## Символи
### `HoverPreviewState`
Стан прев’ю картки рядка (цільовий елемент, дані рядка, індикатор активності).
### `HoverPreviewProps`
Властивості компонента `HoverPreview` (`state`, `anchorName`, `onClose`, `onPointerEnter`, `onPointerLeave`).
### `useHoverPreviewController`
Керує 350 мс hover-intent дебаунсом, 1 мс warm transfer Delay Group, `safePolygon` та touch-фолбеком `<dialog closedby="any">`.
### `HoverPreview`
Рендерить неблокуючий `popover="hint"` (CSS Anchor Positioning + `@floating-ui/dom` фолбек) із WCAG 1.4.13.

### `PopoverVisibility`
Стан видимості картки попереднього перегляду (`open` | `closed`).

### `PopoverInteraction`
Режим взаємодії з popover (`interactive` | `passive`).
