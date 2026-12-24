# Специфікація `samples/studio/src/App.tsx`

- **Role**: `CompositionRoot`

## Символи
### `originBadgeClass`
Обирає стиль бейджа джерела даних (`live` / `cache` / `fallback`).
### `originLabel`
Формує коротку мітку поточного джерела даних (`fakeapi.dev · Live`, `fakeapi.dev · Cached`, `Offline fallback`).
### `App`
Головна оболонка **NodeLINQ Ops**: компактна верхня панель із вкладками та налаштуванням ліміту рядків (`25/50/100/200`), очищенням локального кешу, плавним перемиканням без розмонтування вкладок, динамічним npm-посиланням у футері (`margin-top: auto`).
### `ORDER_LIMITS`
Дозволені значення кількості рядків для завантаження з `fakeapi.dev`.
