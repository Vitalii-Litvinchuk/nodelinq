# Специфікація `samples/studio/src/App.tsx`

- **Role**: `CompositionRoot`

## Символи
### `originBadgeClass`
Обирає стиль бейджа джерела даних (`live` / `cache` / `fallback`).
### `originLabel`
Формує коротку мітку поточного джерела даних (`fakeapi.dev · Live`, `fakeapi.dev · Cached`, `Offline fallback`).
### `App`
Головна оболонка **NodeLINQ Ops**: автоматично завантажує реальні `products`, `orders`, `users` із `fakeapi.dev` (із 15-хв кешем та чесним fallback), керує hash-навігацією між 6 робочими вкладками.
