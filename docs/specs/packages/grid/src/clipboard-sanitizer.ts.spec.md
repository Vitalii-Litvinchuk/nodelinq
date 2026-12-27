# Специфікація `packages/grid/src/clipboard-sanitizer.ts`

- **Role**: `CompositionRoot`

## Символи
### `detectFormulaInjection`
Визначає ризик OWASP CWE-1236 на текстових значеннях без хибних спрацювань на від’ємні числа.
### `neutralizeFormulaCell`
Екранує небезпечний префікс при експорті в CSV/XLSX.
### `parseLocaleNumber`
Локаль-свідоме розпізнавання чисел (`auto` | `us` | `eu`) без мовчазного `NaN`.
### `inferColumnNumberLocale`
Визначає ймовірну локаль колонки за позицією крапки та коми.
### `detectHeaderAndMapColumns`
Розпізнає заголовок і виконує автомапінг стовпців на `ColumnDef`.
### `prepareClipboardRows`
Будує типізовані рядки, виявляє CWE-1236 та числові помилки.
### `validateClipboardRows`
Запускає `ValidatorStage` поверх Standard Schema v1 (синхронно чи асинхронно).
### `normalizeHeaderToken`
Нормалізує назву заголовка до нижнього регістру без роздільників для зіставлення колонок.
