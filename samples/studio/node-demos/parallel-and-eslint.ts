/**
 * Native Node.js 24+ showcase for the two Node-focused packages:
 * 1. @nodelinq/parallel (real worker_threads + SharedArrayBuffer 2-pass compaction)
 * 2. @nodelinq/eslint-plugin (real ESLint v10 Linter checking both rules + suggestions)
 */

import { performance } from 'node:perf_hooks';
import { Linter } from 'eslint';
import nodelinqPlugin from '@nodelinq/eslint-plugin';
import { disposeWorkerPool, parallel$ } from '@nodelinq/parallel';

async function runParallelDemo(): Promise<void> {
  const input = new Float64Array(100_000);
  for (let i = 0; i < input.length; i++) {
    input[i] = ((i * 2654435761) >>> 0) % 10_000;
  }

  const t0 = performance.now();
  try {
    const result = await parallel$(input, {
      env: { threshold: 5_000, factor: 1.15 },
      minParallelSize: 10_000,
    })
      .where((v, env) => v > env.threshold)
      .select((v, env) => v * env.factor)
      .$;
    const elapsedMs = performance.now() - t0;
    console.log(
      `[@nodelinq/parallel] ${result.constructor.name} length=${String(result.length)} elapsed=${elapsedMs.toFixed(2)}ms (first=${String(result[0]?.toFixed(2))})`,
    );
  } finally {
    await disposeWorkerPool();
  }
}

function runEslintDemo(): void {
  const linter = new Linter();
  const sampleCode = [
    "import { $ } from '@nodelinq/core';",
    'const ints = $(new Int32Array([1, 3])).select((x) => x * 1.5).$;',
    'const floats = $([1e100, 1.5]).to(Float32Array);',
    'void [ints, floats];',
  ].join('\n');

  const messages = linter.verify(sampleCode, [
    {
      files: ['**/*.js'],
      languageOptions: { ecmaVersion: 2024, sourceType: 'module' },
      plugins: { '@nodelinq': nodelinqPlugin as unknown as Record<string, unknown> },
      rules: {
        '@nodelinq/lossy-integer-conversion': 'warn',
        '@nodelinq/lossy-float-conversion': 'warn',
      },
    },
  ]);

  console.log(`[@nodelinq/eslint-plugin] ESLint v10 findings: ${String(messages.length)}`);
  for (const msg of messages) {
    console.log(`  - [${msg.ruleId ?? 'unknown'}] L${String(msg.line)}: ${msg.message}`);
    for (const s of msg.suggestions ?? []) {
      console.log(`      suggestion: ${s.desc}`);
    }
  }
}

async function main(): Promise<void> {
  await runParallelDemo();
  runEslintDemo();
}

await main();
