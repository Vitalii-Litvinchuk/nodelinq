import { RuleTester } from 'eslint';
import { describe, it } from 'node:test';
import tsParser from '@typescript-eslint/parser';
import { lossyIntegerConversionRule } from '../src/lossy-integer-conversion.ts';

describe('@nodelinq/eslint-plugin: lossy-integer-conversion', () => {
  it('detects lossy projections and honors safe guards & suggestions (untyped mode)', () => {
    const tester = new RuleTester({ languageOptions: { ecmaVersion: 2024, sourceType: 'module' } });
    tester.run('lossy-integer-conversion', lossyIntegerConversionRule as never, {
      valid: [
        // Float64Array is not an integer shape.
        'new Float64Array([1, 2]).$.select(x => x * 1.5).$;',
        // Explicit rounding silences warning.
        'new Int32Array([1, 2]).$.select(x => Math.round(x * 1.5)).$;',
        'new Int32Array([1, 2]).$.select(x => (x * 1.5) | 0).$;',
        // Explicit numeric policy silences warning.
        'new Int32Array([1, 2]).$.select(x => x * 1.5).numeric("round").$;',
        'new Uint8Array([10]).$.select(x => x + 250).numeric("clamp").$;',
        // Integer arithmetic without strictOverflow stays quiet.
        'new Int32Array([1, 2]).$.select(x => x + 1).$;',
        // Leaving integer shape via .as(Array) is safe.
        'new Int32Array([1, 2]).$.as(Array).select(x => x * 1.5).$;',
      ],
      invalid: [
        {
          code: 'new Int32Array([1, 2]).$.select(x => x * 1.5).$;',
          errors: [
            {
              messageId: 'lossyConversion',
              suggestions: [
                { messageId: 'suggestPolicy', output: 'new Int32Array([1, 2]).$.select(x => x * 1.5).numeric(\'truncate\').$;' },
                { messageId: 'suggestPolicy', output: 'new Int32Array([1, 2]).$.select(x => x * 1.5).numeric(\'round\').$;' },
                { messageId: 'suggestPolicy', output: 'new Int32Array([1, 2]).$.select(x => x * 1.5).numeric(\'clamp\').$;' },
                { messageId: 'suggestPolicy', output: 'new Int32Array([1, 2]).$.select(x => x * 1.5).numeric(\'throw\').$;' },
              ],
            },
          ],
        },
        {
          code: 'const ints = new Uint8Array([1, 2]); ints.$.select(x => x / 2).$;',
          errors: [{ messageId: 'lossyConversion', suggestions: 4 }],
        },
        {
          code: 'Buffer.from([1, 2]).$.select(() => 300).$;',
          errors: [{ messageId: 'lossyConversion', suggestions: 4 }],
        },
        {
          code: 'new Int32Array([1, 2]).$.select(x => Math.sqrt(x)).$;',
          errors: [{ messageId: 'lossyConversion', suggestions: 4 }],
        },
        {
          code: 'new Int32Array([1, 2]).$.select(x => x + 1).$;',
          options: [{ strictOverflow: true }],
          errors: [{ messageId: 'lossyConversion', suggestions: 4 }],
        },
        {
          code: 'new Float32Array([1, 2]).$.select(x => x * 1.5).$;',
          options: [{ strictFloat: true }],
          errors: [{ messageId: 'lossyConversion', suggestions: 4 }],
        },
      ],
    });
  });

  it('parses TypeScript syntax cleanly via @typescript-eslint/parser', () => {
    const tester = new RuleTester({
      languageOptions: {
        parser: tsParser as never,
        parserOptions: { ecmaVersion: 2024, sourceType: 'module' },
      },
    });
    tester.run('lossy-integer-conversion-ts', lossyIntegerConversionRule as never, {
      valid: [
        'const xs = new Int32Array([1, 2]); xs.$.select((x: number) => Math.trunc(x / 2)).$;',
      ],
      invalid: [
        {
          code: 'const xs = new Int32Array([1, 2]); xs.$.select((x: number) => x / 2).$;',
          errors: [{ messageId: 'lossyConversion', suggestions: 4 }],
        },
      ],
    });
  });
});
