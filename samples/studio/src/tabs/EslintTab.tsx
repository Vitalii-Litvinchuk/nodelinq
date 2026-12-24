import { createMemo, createSignal, For } from 'solid-js';
import { $ } from '@nodelinq/core';

export type RuleDemoId = 'integer' | 'float';

interface RuleSpec {
  readonly id: RuleDemoId;
  readonly name: string;
  readonly problemCode: string;
  readonly fixedCode: string;
  readonly diagnostic: string;
  readonly suggestions: readonly string[];
}

const RULE_SPECS: readonly RuleSpec[] = [
  {
    id: 'integer',
    name: '@nodelinq/lossy-integer-conversion',
    problemCode: `$(new Int32Array([1, 3]))\n  .select((x) => x * 1.5)\n  .$`,
    fixedCode: `$(new Int32Array([1, 3]))\n  .select((x) => x * 1.5)\n  .numeric('round')\n  .$`,
    diagnostic:
      'Potential lossy conversion into Int32Array: fractional values are truncated and out-of-range numbers wrap. Add .numeric(...) explicitly.',
    suggestions: [
      "Append .numeric('round') to round fractional values explicitly.",
      "Append .numeric('throw') to throw RangeError on precision loss.",
    ],
  },
  {
    id: 'float',
    name: '@nodelinq/lossy-float-conversion',
    problemCode: `$([1e100, 1.5])\n  .to(Float32Array)`,
    fixedCode: `$([1e100, 1.5])\n  .to(Float32Array, { strictFloat: 'warn' })`,
    diagnostic:
      "Narrowing JS numbers to Float32Array may overflow to Infinity or underflow to 0. Pass { strictFloat: 'warn' | 'ignore' }.",
    suggestions: [
      "Pass { strictFloat: 'warn' } to observe overflow/underflow warnings.",
      "Pass { strictFloat: 'ignore' } to acknowledge intentional narrowing.",
    ],
  },
];

export function EslintTab() {
  const [ruleId, setRuleId] = createSignal<RuleDemoId>('integer');
  const [showFixed, setShowFixed] = createSignal(false);

  const activeRule = createMemo(() => RULE_SPECS.find((r) => r.id === ruleId())!);

  const runtimeDemo = createMemo(() => {
    if (ruleId() === 'integer') {
      const truncated = Array.from($(new Int32Array([1, 3])).select((x) => x * 1.5).numeric('truncate').$);
      const rounded = Array.from($(new Int32Array([1, 3])).select((x) => x * 1.5).numeric('round').$);
      return `truncate: [${truncated.join(', ')}] | round: [${rounded.join(', ')}]`;
    }
    const f32 = Array.from($([1e100, 1.5]).to(Float32Array, { strictFloat: 'ignore' }));
    const f64 = Array.from($([1e100, 1.5]).to(Float64Array));
    return `Float64Array: [${f64.join(', ')}] | Float32Array: [${f32.join(', ')}]`;
  });

  return (
    <section id="panel-lint" role="tabpanel" aria-labelledby="tab-lint" class="tab-panel">
      <div class="tab-intro">
        <div>
          <h2>Precision Lint</h2>
          <p>Catch silent integer truncation and float overflow in ESLint / Oxlint with explicit editor suggestions.</p>
        </div>
        <span class="pkg-name">@nodelinq/eslint-plugin</span>
      </div>

      <div class="split-grid">
        <div class="surface-panel">
          <div class="controls-row" style={{ 'justify-content': 'space-between' }}>
            <div class="seg-group" role="group" aria-label="ESLint rule">
              <For each={RULE_SPECS}>
                {(rule) => (
                  <button
                    type="button"
                    class="seg-btn"
                    aria-pressed={ruleId() === rule.id ? 'true' : 'false'}
                    onClick={() => {
                      setRuleId(rule.id);
                      setShowFixed(false);
                    }}
                  >
                    {rule.id === 'integer' ? 'lossy-integer' : 'lossy-float'}
                  </button>
                )}
              </For>
            </div>
            <div class="seg-group" role="group" aria-label="Code state">
              <button type="button" class="seg-btn" aria-pressed={!showFixed() ? 'true' : 'false'} onClick={() => setShowFixed(false)}>
                Before
              </button>
              <button type="button" class="seg-btn" aria-pressed={showFixed() ? 'true' : 'false'} onClick={() => setShowFixed(true)}>
                After
              </button>
            </div>
          </div>

          <div class="rule-card">
            <div class="controls-row" style={{ 'justify-content': 'space-between' }}>
              <strong>{activeRule().name}</strong>
              <span class={showFixed() ? 'badge badge-accent' : 'badge badge-warn'}>
                {showFixed() ? 'Clean' : '1 Warning'}
              </span>
            </div>
            <div class={showFixed() ? 'callout' : 'callout callout-warn'}>
              {showFixed() ? 'Explicit policy declared.' : activeRule().diagnostic}
            </div>
            <ul class="suggestion-list">
              <For each={activeRule().suggestions}>{(s) => <li>{s}</li>}</For>
            </ul>
          </div>

          <p class="panel-label">Runtime Output</p>
          <div class="output-box">{runtimeDemo()}</div>
        </div>

        <div class="surface-panel">
          <p class="panel-label">{showFixed() ? 'Fixed' : 'Flagged'}</p>
          <pre class="code-block">{showFixed() ? activeRule().fixedCode : activeRule().problemCode}</pre>
          <p class="panel-label">eslint.config.mjs</p>
          <pre class="code-block">{`import nodelinq from '@nodelinq/eslint-plugin';

export default [nodelinq.configs.recommended];`}</pre>
        </div>
      </div>
    </section>
  );
}
