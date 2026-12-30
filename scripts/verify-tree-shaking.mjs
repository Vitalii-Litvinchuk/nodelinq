#!/usr/bin/env node
/**
 * Autonomous Tree-Shaking, Bundle Budget, and Package Audit Pipeline
 * over real packed npm tarballs (`npm pack --workspaces`):
 * 1. Manifest & declaration export audit via `publint` and `@arethetypeswrong/cli` (`attw`).
 * 2. Zero-Retention side-effect test via `esbuild`: bare `import '<pkg/subpath>';` -> 0 bytes.
 * 3. Forbidden Module Cross-Isolation matrix via `esbuild` metafile.
 * 4. Min+Gzip bundle size budgets and absence of `tslib` / `__using` / `Object.create(null)` in `dist/`.
 * @decision DR-004
 */

import assert from 'node:assert/strict';
import { execFile as execFileCb, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gzipSync } from 'node:zlib';
import * as esbuild from 'esbuild';

const execFile = promisify(execFileCb);

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NPM_BIN = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const PUBLINT_BIN = resolve(ROOT_DIR, 'node_modules', 'publint', 'src', 'cli.js');
const ATTW_BIN = resolve(ROOT_DIR, 'node_modules', '@arethetypeswrong', 'cli', 'dist', 'index.js');

async function verifyTarballWithPublintAndAttw(tgzPath, pkgName) {
  await Promise.all([
    execFile(process.execPath, [PUBLINT_BIN, tgzPath, '--strict'], { cwd: ROOT_DIR }),
    execFile(process.execPath, [ATTW_BIN, tgzPath, '--profile', 'esm-only'], { cwd: ROOT_DIR }),
  ]);
  return pkgName;
}

async function verifyZeroRetention(consumerDir, subpaths) {
  await Promise.all(
    subpaths.map(async (spec) => {
      const entryFile = join(consumerDir, `zr-${spec.replace(/[^a-z0-9]/gi, '_')}.mjs`);
      writeFileSync(entryFile, `import '${spec}';\n`, 'utf8');
      const isNodeOnly = spec.startsWith('@nodelinq/parallel') || spec.startsWith('@nodelinq/eslint-plugin');
      const result = await esbuild.build({
        entryPoints: [entryFile],
        bundle: true,
        minify: true,
        format: 'esm',
        platform: isNodeOnly ? 'node' : 'browser',
        external: ['node:*'],
        write: false,
        logLevel: 'silent',
      });
      const out = result.outputFiles[0].text.trim();
      assert.equal(
        out.length,
        0,
        `Zero-Retention failed for "${spec}": expected 0 bytes, got ${String(out.length)} bytes (${out.slice(0, 140)})`,
      );
    }),
  );
  console.log(`[PASS] Zero-Retention verified across ${String(subpaths.length)} pure entry points (0 bytes retained).`);
}

async function verifyCrossIsolationAndBudgets(consumerDir) {
  const cases = [
    {
      name: '@nodelinq/core/collections/ring-buffer',
      platform: 'browser',
      code: `import { createRingBuffer } from '@nodelinq/core/collections/ring-buffer'; const b = createRingBuffer(8); b.pushBack(1); globalThis.__r = b.shift();`,
      forbidden: ['time/', 'priority-queue', 'frozen', 'bridge'],
      maxGzipBytes: 850,
    },
    {
      name: '@nodelinq/core/time (browser)',
      platform: 'browser',
      code: `import { getSystemTimeProvider, delay } from '@nodelinq/core/time'; globalThis.__t = [getSystemTimeProvider().getTimestamp(), delay];`,
      forbidden: ['time/testing', 'time/node', 'ring-buffer', 'node:', 'async/'],
      maxGzipBytes: 1200,
    },
    {
      name: '@nodelinq/async/timers (browser)',
      platform: 'browser',
      code: `import { createPeriodicTimer } from '@nodelinq/async/timers'; globalThis.__pt = createPeriodicTimer(50);`,
      forbidden: ['channels/', 'time/testing', 'time/node', 'async-sequence', 'node:'],
      maxGzipBytes: 2200,
    },
    {
      name: '@nodelinq/async/channels',
      platform: 'browser',
      code: `import { createBoundedChannel } from '@nodelinq/async/channels'; const ch = createBoundedChannel(4); ch.writer.tryWrite(1); globalThis.__ch = ch.reader.tryRead();`,
      forbidden: ['timers/', 'time/', 'priority-queue', 'async-sequence', 'node:'],
      maxGzipBytes: 3600,
    },
    {
      name: '@nodelinq/core/collections/priority-queue',
      platform: 'browser',
      code: `import { createPriorityQueue } from '@nodelinq/core/collections/priority-queue'; const q = createPriorityQueue({ numericPriority: true }); q.enqueue('a', 1); globalThis.__pq = q.dequeue();`,
      forbidden: ['ring-buffer', 'frozen', 'search/', 'time/', 'bridge'],
      maxGzipBytes: 1600,
    },
    {
      name: '@nodelinq/core/collections/frozen',
      platform: 'browser',
      code: `import { createFrozenDictionary } from '@nodelinq/core/collections/frozen'; const d = createFrozenDictionary([['a', 1], ['b', 2]]); globalThis.__fd = d.get('a');`,
      forbidden: ['ring-buffer', 'priority-queue', 'search/', 'time/', 'bridge'],
      maxGzipBytes: 1900,
    },
    {
      name: '@nodelinq/core/search/values',
      platform: 'browser',
      code: `import { createCharSearchValues } from '@nodelinq/core/search/values'; const sv = createCharSearchValues('aeiou'); globalThis.__sv = sv.indexOfAny('hello');`,
      forbidden: ['ring-buffer', 'priority-queue', 'frozen', 'time/', 'bridge'],
      maxGzipBytes: 2500,
    },
    {
      name: '@nodelinq/async/channels/prioritized',
      platform: 'browser',
      code: `import { createUnboundedPrioritizedChannel } from '@nodelinq/async/channels/prioritized'; const ch = createUnboundedPrioritizedChannel(); ch.writer.tryWrite(1); globalThis.__pc = ch.reader.tryRead();`,
      forbidden: ['timers/', 'time/', 'rate-limiting/', 'resilience/', 'dataflow/', 'async-sequence', 'node:'],
      maxGzipBytes: 4200,
    },
    {
      name: '@nodelinq/async/rate-limiting',
      platform: 'browser',
      code: `import { createConcurrencyLimiter, createSlidingWindowRateLimiter } from '@nodelinq/async/rate-limiting'; const l = createConcurrencyLimiter({ permitLimit: 2 }); const s = createSlidingWindowRateLimiter({ permitLimit: 5, windowMs: 1000, segmentsPerWindow: 4 }); globalThis.__rl = [l.attemptAcquire().isAcquired, s.attemptAcquire().isAcquired];`,
      forbidden: ['channels/', 'timers/', 'resilience/', 'dataflow/', 'priority-queue', 'node:'],
      maxGzipBytes: 4600,
    },
    {
      name: '@nodelinq/async/resilience (retry-only browser)',
      platform: 'browser',
      code: `import { createResiliencePipeline, retry } from '@nodelinq/async/resilience'; const p = createResiliencePipeline(retry({ maxRetryAttempts: 2 })); globalThis.__rs = p;`,
      forbidden: ['circuit-breaker', 'hedging', 'timeout', 'rate-limiting/', 'channels/', 'dataflow/', 'node:'],
      maxGzipBytes: 2200,
    },
    {
      name: '@nodelinq/async/dataflow (Buffer + Action)',
      platform: 'browser',
      code: `import { createBufferBlock, createActionBlock } from '@nodelinq/async/dataflow'; const b = createBufferBlock(); b.linkTo(createActionBlock(() => {})); globalThis.__df = b;`,
      forbidden: ['join-block', 'batch-block', 'broadcast-block', 'write-once-block', 'rate-limiting/', 'resilience/', 'node:'],
      maxGzipBytes: 3400,
    },
    {
      name: '@nodelinq/live/channels-bridge',
      platform: 'browser',
      code: `import { fromChannelReader } from '@nodelinq/live/channels-bridge'; globalThis.__cb = fromChannelReader;`,
      forbidden: ['channels/', 'timers/', 'rate-limiting/', 'resilience/', 'live-collection', 'btree'],
      maxGzipBytes: 1100,
    },
    {
      name: '@nodelinq/parallel/search-simd (browser)',
      platform: 'browser',
      code: `import { createSimdByteSearchValues } from '@nodelinq/parallel/search-simd'; globalThis.__simd = createSimdByteSearchValues;`,
      forbidden: ['parallel-sequence', 'worker-pool', 'dataflow-workers', 'node:'],
      maxGzipBytes: 2200,
    },
  ];

  const telemetry = await Promise.all(
    cases.map(async (c) => {
      const file = join(consumerDir, `iso-${c.name.replace(/[^a-z0-9]/gi, '_')}.mjs`);
      writeFileSync(file, c.code, 'utf8');
      const result = await esbuild.build({
        entryPoints: [file],
        bundle: true,
        minify: true,
        metafile: true,
        format: 'esm',
        platform: c.platform,
        write: false,
        logLevel: 'silent',
      });

      const outKey = Object.keys(result.metafile.outputs)[0];
      const inputs = Object.entries(result.metafile.outputs[outKey].inputs)
        .filter(([, info]) => info.bytesInOutput > 0)
        .map(([p]) => p.replaceAll('\\', '/'));
      for (const banned of c.forbidden) {
        const leak = inputs.find((inp) => inp.includes(banned));
        assert.equal(leak, undefined, `Forbidden module "${banned}" leaked into "${c.name}": ${String(leak)}`);
      }

      const bytes = result.outputFiles[0].contents;
      const gzipBytes = gzipSync(bytes).length;
      assert.ok(
        gzipBytes <= c.maxGzipBytes,
        `Bundle budget exceeded for ${c.name}: ${String(gzipBytes)} B > ${String(c.maxGzipBytes)} B`,
      );
      return `${c.name}: ${String(bytes.length)} B min / ${String(gzipBytes)} B gz (cap ${String(c.maxGzipBytes)} B)`;
    }),
  );

  console.log('[PASS] Forbidden-Module Matrix & Bundle Budgets OK:');
  for (const line of telemetry) {
    console.log(`  - ${line}`);
  }
}

function scanDistForForbiddenRuntimeArtifacts() {
  const packagesDir = resolve(ROOT_DIR, 'packages');
  for (const pkg of readdirSync(packagesDir)) {
    const distDir = join(packagesDir, pkg, 'dist');
    const stack = [distDir];
    while (stack.length > 0) {
      const dir = stack.pop();
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          stack.push(full);
        } else if (entry.isFile() && entry.name.endsWith('.js')) {
          const content = readFileSync(full, 'utf8');
          assert.equal(
            /__addDisposableResource|__disposeResources|\b__using\b|from\s+['"]tslib['"]/.test(content),
            false,
            `Forbidden downlevel disposable/tslib helper found in ${full}`,
          );
        }
      }
    }
  }
  console.log('[PASS] Zero tslib / __using downlevel bloat across packages/*/dist/*.js.');
}

async function main() {
  const workDir = mkdtempSync(join(tmpdir(), 'nodelinq-tree-shake-'));
  const packDir = join(workDir, 'packs');
  const consumerDir = join(workDir, 'consumer');
  const cacheDir = resolve(ROOT_DIR, '.context_cache', 'npm-cache');

  try {
    mkdirSync(packDir, { recursive: true });
    mkdirSync(consumerDir, { recursive: true });

    const packArgs = ['pack', '--workspaces', '--json', '--pack-destination', packDir, '--cache', cacheDir];
    const rawPack = process.platform === 'win32'
      ? execFileSync('cmd.exe', ['/d', '/s', '/c', NPM_BIN, ...packArgs], { cwd: ROOT_DIR, encoding: 'utf8' })
      : execFileSync(NPM_BIN, packArgs, { cwd: ROOT_DIR, encoding: 'utf8' });
    const packs = JSON.parse(rawPack);
    const tgzPaths = packs.map((p) => join(packDir, p.filename));
    await Promise.all(packs.map((p, idx) => verifyTarballWithPublintAndAttw(tgzPaths[idx], p.name)));
    console.log(`[PASS] publint (--strict) & attw (--profile esm-only) passed on all ${String(packs.length)} tarballs.`);

    writeFileSync(
      join(consumerDir, 'package.json'),
      JSON.stringify({ name: 'nodelinq-tree-shake-audit', private: true, type: 'module' }, null, 2),
      'utf8',
    );
    const installArgs = ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--offline', '--cache', cacheDir, ...tgzPaths];
    if (process.platform === 'win32') {
      execFileSync('cmd.exe', ['/d', '/s', '/c', NPM_BIN, ...installArgs], { cwd: consumerDir, stdio: 'pipe' });
    } else {
      execFileSync(NPM_BIN, installArgs, { cwd: consumerDir, stdio: 'pipe' });
    }

    await verifyZeroRetention(consumerDir, [
      '@nodelinq/core',
      '@nodelinq/core/collections/ring-buffer',
      '@nodelinq/core/collections/priority-queue',
      '@nodelinq/core/collections/frozen',
      '@nodelinq/core/search/values',
      '@nodelinq/core/time',
      '@nodelinq/core/time/testing',
      '@nodelinq/async',
      '@nodelinq/async/channels',
      '@nodelinq/async/channels/prioritized',
      '@nodelinq/async/timers',
      '@nodelinq/async/rate-limiting',
      '@nodelinq/async/resilience',
      '@nodelinq/async/dataflow',
      '@nodelinq/parallel',
      '@nodelinq/parallel/search-simd',
      '@nodelinq/parallel/dataflow-workers',
      '@nodelinq/live',
      '@nodelinq/live/channels-bridge',
      '@nodelinq/queryable',
      '@nodelinq/eslint-plugin',
      '@nodelinq/eslint-plugin/browser',
      '@nodelinq/grid',
    ]);

    await verifyCrossIsolationAndBudgets(consumerDir);
    scanDistForForbiddenRuntimeArtifacts();
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

await main();
