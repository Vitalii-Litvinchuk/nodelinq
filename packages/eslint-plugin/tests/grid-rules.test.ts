import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import tsParser from '@typescript-eslint/parser';
import { Linter } from 'eslint';
import plugin from '../src/index.ts';

function lintGrid(code: string, filename: string = 'src/grid.ts') {
  const linter = new Linter({ configType: 'flat' });
  return linter.verify(
    code,
    [
      {
        files: ['**/*.ts', '**/*.tsx'],
        languageOptions: {
          parser: tsParser,
          parserOptions: { ecmaFeatures: { jsx: true } },
        },
        plugins: { '@nodelinq': plugin as unknown as Record<string, unknown> },
        rules: plugin.configs.grid.rules,
      },
    ],
    filename,
  );
}

describe('@nodelinq/eslint-plugin: Data Grid & DI pipeline rules', () => {
  it('detects out-of-order DI stages (array & builder) and offers reorder suggestion', () => {
    const arrBad = lintGrid(`
      const cfg = {
        writeStages: [
          { __stageRank: 30, name: 'validator' },
          { __stageRank: 20, name: 'sanitizer' },
        ]
      };
    `);
    assert.equal(arrBad.some((m) => m.ruleId === '@nodelinq/pipeline-stage-order' && (m.suggestions?.length ?? 0) === 1), true);

    const builderBad = lintGrid(`builder.withSource(s).withSanitizer(san).withBatcher(bat).withValidator(val);`);
    assert.equal(builderBad.some((m) => m.ruleId === '@nodelinq/pipeline-stage-order'), true);

    const good = lintGrid(`builder.withSource(s).withSanitizer(san).withValidator(val).withBatcher(bat).build();`);
    assert.equal(good.length, 0);
  });

  it('blocks degenerate no-op / null mandatory stages', () => {
    const msgs = lintGrid(`
      builder.withSanitizer((x) => x);
      overrideStage(VALIDATOR_TOKEN, () => ({ valid: true }));
    `);
    assert.equal(msgs.filter((m) => m.ruleId === '@nodelinq/require-mandatory-stages').length, 2);
  });

  it('blocks Branded Type forgery and @ts-expect-error bypasses on .build()', () => {
    const msgs = lintGrid(`
      const hacked = raw as unknown as SanitizedBatch<Order>;
      // @ts-expect-error skip typestate
      builder.build();
    `);
    assert.equal(msgs.filter((m) => m.ruleId === '@nodelinq/no-brand-forgery').length, 2);
  });

  it('forbids mutations inside render callbacks while allowing fresh local temp arrays', () => {
    const bad = lintGrid(`
      const col = {
        renderCell: (ctx) => {
          ctx.row.status = 'paid';
          externalList.sort();
          const tmp = [];
          tmp.push('ok');
          return tmp.join('');
        }
      };
    `);
    const mutErrors = bad.filter((m) => m.ruleId === '@nodelinq/no-mutation-in-render-callback');
    assert.equal(mutErrors.length, 2);
  });

  it('blocks direct store bypasses inside Grid components and DOM calls in headless stages', () => {
    const bypass = lintGrid(`
      function OrderGrid() {
        liveCollection.patch(1, { total: 50 });
        return null;
      }
    `);
    assert.equal(bypass.some((m) => m.ruleId === '@nodelinq/no-direct-store-bypass'), true);

    const domInHeadless = lintGrid(`
      const stage = { __stageRank: 30, name: 'bad', execute(rows) { document.createElement('div'); return rows; } };
    `);
    assert.equal(domInHeadless.some((m) => m.ruleId === '@nodelinq/di-contract-sealed-output'), true);
  });

  it('blocks unsafe HTML sinks in clipboard code and warns on unwrapped reactive stores in $()', () => {
    const unsafeHtml = lintGrid(`function parseClipboard(el, html) { el.innerHTML = html; }`, 'src/clipboard.ts');
    assert.equal(unsafeHtml.some((m) => m.ruleId === '@nodelinq/no-unsafe-clipboard-html'), true);

    const unwrapped = lintGrid(`const x = $(store).where((r) => r.ok).$;`);
    assert.equal(unwrapped.some((m) => m.ruleId === '@nodelinq/no-unwrapped-proxy-in-linq'), true);

    const wrapped = lintGrid(`const x = $(snapshot(store)).where((r) => r.ok).$;`);
    assert.equal(wrapped.length, 0);
  });
});
