import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  detectFormulaInjection,
  detectHeaderAndMapColumns,
  neutralizeFormulaCell,
  parseClipboardPayload,
  parseDelimitedMatrix,
  parseLocaleNumber,
  validateClipboardRows,
  type ColumnDef,
  type HtmlParserLike,
  type StandardSchemaV1,
} from '../src/index.ts';

interface PasteRow {
  readonly id: string | number;
  readonly code: string;
  readonly total: number;
  readonly active: boolean;
}

const COLUMNS: readonly ColumnDef<PasteRow>[] = [
  { id: 'code', label: 'Order Code', priority: 'primary', type: 'text', synonyms: ['order', 'sku'] },
  { id: 'total', label: 'Amount', priority: 'primary', type: 'number', synonyms: ['price', 'total_usd'] },
  { id: 'active', label: 'Active', priority: 'secondary', type: 'boolean' },
];

describe('@nodelinq/grid — Smart Ctrl+V Clipboard Parser', () => {
  it('parses JSON, NDJSON, RFC 4180 multiline CSV with BOM & sep=;, and single values', () => {
    const json = parseClipboardPayload({ text: '[{"code":"A-1","total":42.5}]' });
    assert.equal(json.format, 'json');
    assert.deepEqual(json.matrix, [['code', 'total'], ['A-1', '42.5']]);

    const ndjson = parseClipboardPayload({ text: '{"code":"X"}\n{"code":"Y"}' });
    assert.equal(ndjson.format, 'ndjson');
    assert.equal(ndjson.matrix.length, 3);

    const csv = parseDelimitedMatrix('\uFEFFsep=;\n"Order\nCode";"Amount"\n"ORD""1";12,50\n');
    assert.equal(csv.delimiter, ';');
    assert.deepEqual(csv.matrix, [
      ['Order\nCode', 'Amount'],
      ['ORD"1', '12,50'],
    ]);

    const single = parseClipboardPayload({ text: 'just-one-cell' });
    assert.equal(single.format, 'single');
    assert.deepEqual(single.matrix, [['just-one-cell']]);
  });

  it('extracts Google Sheets data-sheets-value (preserving leading zeros) cleanly', () => {
    const fakeParser: HtmlParserLike = {
      parseFromString: () => ({
        querySelector: () => ({
          querySelectorAll: () => [
            {
              querySelectorAll: () => [
                { textContent: '01', getAttribute: (n: string) => (n === 'data-sheets-value' ? '{"1":2,"2":"01"}' : null) },
                { textContent: '12.50', getAttribute: () => null },
              ],
            },
          ],
        }),
      }),
    };
    const res = parseClipboardPayload(
      { html: '<table data-sheets-value="{}"><tr><td>01</td><td>12.50</td></tr></table>', text: '1\t12.50' },
      fakeParser,
    );
    assert.equal(res.format, 'google-sheets-html');
    assert.equal(res.matrix[0]![0], '01');
  });

  it('detects CWE-1236 on text columns without breaking negative numbers and validates via Standard Schema v1', async () => {
    assert.equal(detectFormulaInjection('=SUM(A1:A5)'), '=');
    assert.equal(detectFormulaInjection('＝cmd|calc'), '＝');
    assert.equal(detectFormulaInjection('-149.90'), null);
    assert.equal(detectFormulaInjection('-$45.00'), null);
    assert.equal(neutralizeFormulaCell('=HYPERLINK("x")'), "'=HYPERLINK(\"x\")");
    assert.equal(neutralizeFormulaCell('-149.90'), '-149.90');

    assert.deepEqual(parseLocaleNumber('1.234,56', 'eu'), { ok: true, value: 1234.56 });
    assert.deepEqual(parseLocaleNumber('1,234.56', 'us'), { ok: true, value: 1234.56 });
    assert.equal(parseLocaleNumber('not-a-num', 'us').ok, false);

    const parsed = parseClipboardPayload({
      text: 'sku\tprice\tactive\n=CMD()\t1.234,56\ttrue\nORD-2\t-42.50\tfalse',
    });
    const mapped = detectHeaderAndMapColumns(parsed.matrix, COLUMNS);
    assert.equal(mapped.hasHeader, true);
    assert.equal(mapped.mappings[0]!.targetColumnId, 'code');

    const schema: StandardSchemaV1<PasteRow> = {
      '~standard': {
        version: 1,
        vendor: 'test',
        validate(val) {
          const r = val as PasteRow;
          if (r.total < 0) return { issues: [{ message: 'Total must be >= 0', path: ['total'] }] };
          return { value: r };
        },
      },
    };

    const validated = await validateClipboardRows(mapped.dataRows, mapped.mappings, COLUMNS, { schema });
    assert.equal(validated.rows[0]!.total, 1234.56);
    assert.equal(validated.issues.some((i) => i.severity === 'cwe-1236' && i.rowIndex === 0), true);
    assert.equal(validated.issues.some((i) => i.severity === 'error' && i.rowIndex === 1 && i.columnId === 'total'), true);
  });
});
