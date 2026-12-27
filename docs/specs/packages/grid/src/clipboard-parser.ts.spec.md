# Специфікація `packages/grid/src/clipboard-parser.ts`

- **Role**: `CompositionRoot`

## Символи
### `parseClipboardPayload`
Пріоритетний каскад парсингу `Ctrl+V`: JSON/NDJSON → Google Sheets/Excel HTML (`DOMParser`) → RFC 4180 CSV/TSV → одиничне значення.
### `HtmlParserLike`
Структурний інтерфейс браузерного `DOMParser` або мока для Node-тестів.
### `parseHtmlTable`
Витягує матрицю з HTML-таблиці з урахуванням `data-sheets-value` та `colspan`/`rowspan`.
### `parseDelimitedMatrix`
Zero-dep RFC 4180 скінченний автомат парсингу CSV/TSV із BOM і `sep=;`.
### `detectDelimiter`
Автовизначення роздільника за мінімальною дисперсією ширини перших рядків.
### `getDefaultHtmlParser`
Повертає браузерний `DOMParser` або `undefined`.
### `readSheetsValue`
Читає типізований `data-sheets-value` із Google Sheets HTML.
### `tryParseJson`
Пробує розпарсити JSON або порядковий NDJSON.
### `objectsToMatrix`
Перетворює масив JSON-об’єктів у 2D-матрицю із заголовком.
