# Специфікація `samples/studio/src/grid/PastePreviewDialog.tsx`

- **Role**: `CompositionRoot`

## Символи
### `PasteFilterMode`
Об’єднання режимів фільтрації рядків імпорту (`'all' | 'errors' | 'formula'`).
### `PastePreviewDialogProps`
Властивості модального діалогу імпорту з буфера обміну (`open`, `payload`, `columns`, `nextId`, `onApply`, `onClose`).
### `PastePreviewDialog`
Нативний `<dialog>` попереднього перегляду вставки (формат, заголовок, US/EU локаль, маппінг колонок, інлайн-виправлення й атомарне застосування).

### `DialogVisibility`
Стан видимості модального діалогу (`open` | `closed`).

### `HeaderMode`
Режим розпізнавання заголовка таблиці імпорту (`auto` | `with-header` | `no-header`).
