import { createMemo, createSignal, For } from 'solid-js';
import { $ } from '@nodelinq/core';

export type RuleDemoId = 'integer' | 'float' | 'pipeline-order' | 'brand-forgery';

interface RuleSpec {
  readonly id: RuleDemoId;
  readonly shortLabel: string;
  readonly name: string;
  readonly configPreset: 'recommended' | 'grid';
  readonly problemCode: string;
  readonly fixedCode: string;
  readonly diagnostic: string;
  readonly suggestions: readonly string[];
}

const RULE_SPECS: readonly RuleSpec[] = [
  {
    id: 'integer',
    shortLabel: 'lossy-integer',
    name: '@nodelinq/lossy-integer-conversion',
    configPreset: 'recommended',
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
    shortLabel: 'lossy-float',
    name: '@nodelinq/lossy-float-conversion',
    configPreset: 'recommended',
    problemCode: `$([1e100, 1.5])\n  .to(Float32Array)`,
    fixedCode: `$([1e100, 1.5])\n  .to(Float32Array, { strictFloat: 'warn' })`,
    diagnostic:
      "Narrowing JS numbers to Float32Array may overflow to Infinity or underflow to 0. Pass { strictFloat: 'warn' | 'ignore' }.",
    suggestions: [
      "Pass { strictFloat: 'warn' } to observe overflow/underflow warnings.",
      "Pass { strictFloat: 'ignore' } to acknowledge intentional narrowing.",
    ],
  },
  {
    id: 'pipeline-order',
    shortLabel: 'grid-stage-order',
    name: '@nodelinq/pipeline-stage-order',
    configPreset: 'grid',
    problemCode: `sealGridStages(readStages, [\n  validatorStage,\n  sanitizerStage,\n  batcherStage,\n]);`,
    fixedCode: `sealGridStages(readStages, [\n  sanitizerStage,\n  validatorStage,\n  batcherStage,\n]);`,
    diagnostic:
      'Write pipeline stage "sanitizerStage" (rank 20) appears after "validatorStage" (rank 30). Sanitizer must execute before Validator.',
    suggestions: [
      'Reorder array stages monotonically by __stageRank (Sanitizer -> Validator -> BatchStaging).',
    ],
  },
  {
    id: 'brand-forgery',
    shortLabel: 'no-brand-forgery',
    name: '@nodelinq/no-brand-forgery',
    configPreset: 'grid',
    problemCode: `const stage = {\n  execute: (batch) => batch as SanitizedBatch,\n};`,
    fixedCode: `const stage = defineSanitizerStage('trim', (batch) =>\n  batch.map((m) => ...),\n);`,
    diagnostic:
      'Bypassing grid Typestate via "SanitizedBatch" assertion weakens pipeline guarantees. Use defineSanitizerStage(...) instead.',
    suggestions: [
      'Wrap the stage with defineSanitizerStage / defineValidatorStage / defineBatchStagingStage from @nodelinq/grid.',
    ],
  },
];

export function EslintTab() {
  const [ruleId, setRuleId] = createSignal<RuleDemoId>('integer');
  const [showFixed, setShowFixed] = createSignal(false);

  const activeRule = createMemo(() => RULE_SPECS.find((r) => r.id === ruleId())!);

  const runtimeDemo = createMemo(() => {
    const id = ruleId();
    if (id === 'integer') {
      const truncated = Array.from($(new Int32Array([1, 3])).select((x) => x * 1.5).numeric('truncate').$);
      const rounded = Array.from($(new Int32Array([1, 3])).select((x) => x * 1.5).numeric('round').$);
      return `truncate: [${truncated.join(', ')}] | round: [${rounded.join(', ')}]`;
    }
    if (id === 'float') {
      const f32 = Array.from($([1e100, 1.5]).to(Float32Array, { strictFloat: 'ignore' }));
      const f64 = Array.from($([1e100, 1.5]).to(Float64Array));
      return `Float64Array: [${f64.join(', ')}] | Float32Array: [${f32.join(', ')}]`;
    }
    if (id === 'pipeline-order') {
      return showFixed()
        ? 'sealGridStages(): Sanitizer(20) -> Validator(30) -> BatchStaging(40) [VALID]'
        : 'PipelineInvariantError: Write stage rank 20 must appear after rank 30';
    }
    return showFixed()
      ? 'defineSanitizerStage() returns sealed SanitizerStage<TRow> [0 casts]'
      : 'Error [@nodelinq/no-brand-forgery]: Unsafe cast to SanitizedBatch rejected';
  });

  return (
    <section id="panel-lint" role="tabpanel" aria-labelledby="tab-lint" class="tab-panel">
      <div class="tab-intro">
        <div>
          <h2>Precision &amp; Grid Lint</h2>
          <p>Catch silent numeric loss, misordered DI stages, and brand forgery in ESLint / Oxlint.</p>
        </div>
        <span class="pkg-name">@nodelinq/eslint-plugin</span>
      </div>

      <div class="split-grid">
        <div class="surface-panel">
          <div class="controls-row" style={{ 'justify-content': 'space-between' }}>
            <div class="seg-group" role="group" aria-label="ESLint rule">
              <For each={RULE_SPECS} keyed={(rule) => rule.id}>
                {(rule) => (
                  <button
                    type="button"
                    class="seg-btn"
                    aria-pressed={ruleId() === rule().id ? 'true' : 'false'}
                    onClick={() => {
                      setRuleId(rule().id);
                      setShowFixed(false);
                    }}
                  >
                    {rule().shortLabel}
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
                {showFixed() ? 'Clean' : '1 Diagnostic'}
              </span>
            </div>
            <div class={showFixed() ? 'callout' : 'callout callout-warn'}>
              {showFixed() ? 'Explicit safe pattern verified.' : activeRule().diagnostic}
            </div>
            <ul class="suggestion-list">
              <For each={activeRule().suggestions} keyed={(s) => s}>{(s) => <li>{s()}</li>}</For>
            </ul>
          </div>

          <p class="panel-label">Runtime Output</p>
          <div class="output-box">{runtimeDemo()}</div>
        </div>

        <div class="surface-panel">
          <p class="panel-label">{showFixed() ? 'Fixed' : 'Flagged'}</p>
          <pre class="code-block">{showFixed() ? activeRule().fixedCode : activeRule().problemCode}</pre>
          <p class="panel-label">eslint.config.mjs</p>
          <pre class="code-block">{activeRule().configPreset === 'grid'
            ? `import nodelinq from '@nodelinq/eslint-plugin';\n\nexport default [nodelinq.configs.recommended, nodelinq.configs.grid];`
            : `import nodelinq from '@nodelinq/eslint-plugin';\n\nexport default [nodelinq.configs.recommended];`}</pre>
        </div>
      </div>
    </section>
  );
}
