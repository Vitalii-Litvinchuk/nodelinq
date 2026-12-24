# Специфікація `samples/studio/src/lib/hash-tab.ts`

- **Role**: `Adapter`

## Символи
### `TabId`
Юніон ідентифікаторів 6 кроків вітрини (`core`..`eslint`).
### `TabMeta`
Метадані кроку навігації (`id`, `step`, `label`, `pkg`).
### `SHOWCASE_TABS`
Впорядкований перелік усіх 6 кроків.
### `VALID_IDS`
Набір дозволених ідентифікаторів вкладок.
### `readHashTab`
Читає поточну вкладку з `window.location.hash`.
### `writeHashTab`
Оновлює `window.location.hash` без перезавантаження сторінки.
