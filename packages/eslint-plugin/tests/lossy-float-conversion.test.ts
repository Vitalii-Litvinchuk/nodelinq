import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Linter } from 'eslint';
import plugin from '../src/index.ts';

function lint(code: string) {
  const linter = new Linter({ configType: 'flat' });
  return linter.verify(code, [
    {
      plugins: { '@nodelinq': plugin as unknown as Record<string, unknown> },
      rules: { '@nodelinq/lossy-float-conversion': 'warn' },
    },
  ]);
}

describe('@nodelinq/eslint-plugin: lossy-float-conversion', () => {
  it('warns on .to(Float32Array | Float16Array) without strictFloat and offers suggestions (no autofix)', () => {
    const f32 = lint('const out = seq.to(Float32Array);');
    assert.equal(f32.length, 1);
    assert.equal(f32[0]?.ruleId, '@nodelinq/lossy-float-conversion');
    assert.equal(f32[0]?.fix, undefined);
    assert.equal(f32[0]?.suggestions?.length, 2);

    const f16 = lint('const out = seq.to(Float16Array);');
    assert.equal(f16.length, 1);
  });

  it('stays silent when strictFloat is explicit or target is Float64Array / Int32Array', () => {
    assert.equal(lint("const a = seq.to(Float32Array, { strictFloat: 'warn' });").length, 0);
    assert.equal(lint("const b = seq.to(Float32Array, { strictFloat: 'ignore' });").length, 0);
    assert.equal(lint('const c = seq.to(Float64Array);').length, 0);
    assert.equal(lint('const d = seq.to(Int32Array);').length, 0);
  });
});
