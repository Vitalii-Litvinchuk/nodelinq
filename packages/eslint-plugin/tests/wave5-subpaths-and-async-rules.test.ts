import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import tsParser from '@typescript-eslint/parser';
import { Linter } from 'eslint';
import browserPlugin from '../src/browser.ts';
import plugin from '../src/index.ts';

function verifyWithPlugin(code: string, rules: Record<string, 'warn' | 'error'>) {
  const linter = new Linter();
  return linter.verify(
    code,
    [
      {
        files: ['**/*.ts'],
        plugins: { '@nodelinq': plugin as unknown as Record<string, unknown> },
        languageOptions: {
          parser: tsParser,
          parserOptions: { ecmaVersion: 'latest', sourceType: 'module' },
        },
        rules,
      },
    ],
    'sample.ts',
  );
}

describe('@nodelinq/eslint-plugin Wave 5 rules & ./browser entry point', () => {
  it('flags root barrel imports for autonomous primitives with autofix', () => {
    const linter = new Linter();
    const res = linter.verifyAndFix(
      `import { createRingBuffer } from '@nodelinq/core';`,
      [
        {
          files: ['**/*.ts'],
          plugins: { '@nodelinq': plugin as unknown as Record<string, unknown> },
          languageOptions: { parser: tsParser, parserOptions: { ecmaVersion: 'latest', sourceType: 'module' } },
          rules: { '@nodelinq/prefer-subpath-import': 'error' },
        },
      ],
      'app.ts',
    );
    assert.equal(res.fixed, true);
    assert.equal(res.output, `import { createRingBuffer } from '@nodelinq/core/collections/ring-buffer';`);
  });

  it('catches null-prototype hot paths while allowing new Proxy(Object.create(null), ...)', () => {
    const bad = verifyWithPlugin(
      `const d = Object.create(null); const o = { __proto__: null }; const p = new Proxy(Object.create(null), {});`,
      { '@nodelinq/no-null-proto-hot-path': 'error' },
    );
    assert.equal(bad.length, 2);
  });

  it('catches escaped `using` bindings, missing AbortSignal on PeriodicTimer, uncompleted channels, bad resilience order, and filtered linkTo without nullTarget', () => {
    const msgs = verifyWithPlugin(
      `
      function badUsing() {
        using handle = getHandle();
        return handle;
      }
      async function badTimer(pt) {
        await pt.waitForNextTickAsync();
      }
      async function badChan() {
        const ch = createUnboundedChannel();
        for await (const x of ch.reader.readAllAsync()) {}
      }
      function badPipeline() {
        return createResiliencePipeline(retry(), fallback({ fallbackAction: () => 1 }));
      }
      function badDataflow(src, dst) {
        src.linkTo(dst, { propagateCompletion: true }, (x) => x > 0);
      }
      `,
      {
        '@nodelinq/no-escaped-using': 'error',
        '@nodelinq/periodictimer-require-signal': 'error',
        '@nodelinq/channel-require-complete': 'error',
        '@nodelinq/resilience-pipeline-order': 'error',
        '@nodelinq/dataflow-filtered-link-null-target': 'error',
      },
    );
    assert.equal(msgs.length, 5);
  });

  it('detects floating Disposable handles with type info and stays silent when parserServices is absent', () => {
    const untyped = verifyWithPlugin(
      `limiter.attemptAcquire();`,
      { '@nodelinq/no-floating-disposable': 'error' },
    );
    assert.equal(untyped.length, 0);

    const linter = new Linter();
    const typed = linter.verify(
      `
      interface RateLimitLease { readonly isAcquired: boolean; dispose(): void; }
      declare function acquire(): RateLimitLease;
      acquire();
      const kept = acquire();
      `,
      [
        {
          files: ['**/*.ts'],
          plugins: { '@nodelinq': plugin as unknown as Record<string, unknown> },
          languageOptions: {
            parser: tsParser,
            parserOptions: {
              projectService: {
                allowDefaultProject: ['typed-sample.ts'],
              },
              tsconfigRootDir: path.resolve('packages/eslint-plugin/tests'),
            },
          },
          rules: { '@nodelinq/no-floating-disposable': 'error' },
        },
      ],
      path.resolve('packages/eslint-plugin/tests/typed-sample.ts'),
    );
    assert.equal(typed.length, 1);
  });

  it('exposes all 18 rules via browser entry point', () => {
    assert.equal(Object.keys(browserPlugin.rules).length, 18);
    assert.ok(browserPlugin.configs['strict-type-checked']);
    assert.ok(browserPlugin.configs['tree-shaking']);
  });
});
