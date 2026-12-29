/**
 * Isolated tarball consumer smoke test:
 * 1. Packs all workspace packages via `npm pack --workspaces` into a temp directory.
 * 2. Audits each `.tgz` manifest (no dead `scripts`, no `postinstall`, `types` first in `exports`)
 *    and archive contents (no `docs/`, `src/`, `tests/`, `type-tests/`, `samples/`, `scripts/`, `*.tsbuildinfo`).
 * 3. Installs the packed `.tgz` files into a fresh temp consumer directory outside the monorepo.
 * 4. Imports every public entry point on Node.js 22+ and runs P0/P1 regression checks.
 * 5. Runs consumer `tsc --noEmit` against the real packaged `.d.ts` declarations.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const FORBIDDEN_PREFIXES = ['docs/', 'src/', 'tests/', 'type-tests/', 'samples/', 'scripts/'];
const NPM_BIN = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function verifyArchiveAndManifest(packInfo) {
  for (const file of packInfo.files) {
    const normalized = file.path.replaceAll('\\', '/');
    if (FORBIDDEN_PREFIXES.some((p) => normalized.startsWith(p)) || normalized.endsWith('.tsbuildinfo')) {
      throw new Error(`Forbidden path "${normalized}" leaked into ${packInfo.name} tarball.`);
    }
  }
  const pkgName = packInfo.name.replace('@nodelinq/', '');
  const manifestPath = resolve(process.cwd(), 'packages', pkgName, 'package.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

  if (manifest.scripts && Object.keys(manifest.scripts).length > 0) {
    throw new Error(`Published package ${packInfo.name} must not ship dev scripts: ${Object.keys(manifest.scripts).join(', ')}`);
  }
  if (!manifest.types) {
    throw new Error(`Published package ${packInfo.name} is missing top-level "types".`);
  }
  for (const [subpath, condition] of Object.entries(manifest.exports ?? {})) {
    if (typeof condition === 'object' && condition !== null && 'types' in condition) {
      if (Object.keys(condition)[0] !== 'types') {
        throw new Error(`"types" must be the first condition in exports["${subpath}"] of ${packInfo.name}.`);
      }
    }
  }
}

function main() {
  const workDir = mkdtempSync(join(tmpdir(), 'nodelinq-tarball-verify-'));
  const packDir = join(workDir, 'packs');
  const consumerDir = join(workDir, 'consumer');
  const cacheDir = resolve(process.cwd(), '.context_cache', 'npm-cache');
  const tscBin = resolve(process.cwd(), 'node_modules', 'typescript', 'bin', 'tsc');

  try {
    mkdirSync(packDir, { recursive: true });
    mkdirSync(consumerDir, { recursive: true });

    const rawPack = execFileSync(
      NPM_BIN,
      ['pack', '--workspaces', '--json', '--pack-destination', packDir, '--cache', cacheDir],
      { encoding: 'utf8', shell: process.platform === 'win32' },
    );
    const packs = JSON.parse(rawPack);
    assert.equal(packs.length, 7, `Expected 7 workspace packages, got ${String(packs.length)}`);

    const tgzPaths = [];
    for (const info of packs) {
      verifyArchiveAndManifest(info);
      tgzPaths.push(join(packDir, info.filename));
    }
    console.log(`[PASS] Audited ${String(packs.length)} tarballs & manifests (zero leaks, zero dead scripts).`);

    writeFileSync(
      join(consumerDir, 'package.json'),
      JSON.stringify({ name: 'nodelinq-consumer-smoke', private: true, type: 'module' }, null, 2),
      'utf8',
    );
    execFileSync(
      NPM_BIN,
      ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--offline', '--cache', cacheDir, ...tgzPaths],
      { cwd: consumerDir, stdio: 'pipe', shell: process.platform === 'win32' },
    );

    const smokeScript = `
import assert from 'node:assert/strict';
import { $, Linq } from '@nodelinq/core';
import { async$, asyncFromBatches } from '@nodelinq/async';
import { parallel$ } from '@nodelinq/parallel';
import plugin from '@nodelinq/eslint-plugin';
import { queryable } from '@nodelinq/queryable';
import { toKyselyQuery } from '@nodelinq/queryable/kysely';
import { toDrizzleQuery } from '@nodelinq/queryable/drizzle';
import { createLiveCollection, createLiveParam } from '@nodelinq/live';
import { createStagingOverlay, generateKeyBetween, parseClipboardPayload } from '@nodelinq/grid';
import { createRingBuffer } from '@nodelinq/core/collections/ring-buffer';
import { getSystemTimeProvider, delay } from '@nodelinq/core/time';
import { createFakeTimeProvider } from '@nodelinq/core/time/testing';
import { createBoundedChannel, createUnboundedChannel } from '@nodelinq/async/channels';
import { createUnboundedPrioritizedChannel } from '@nodelinq/async/channels/prioritized';
import { createPeriodicTimer } from '@nodelinq/async/timers';
import { createPriorityQueue } from '@nodelinq/core/collections/priority-queue';
import { createFrozenDictionary } from '@nodelinq/core/collections/frozen';
import { createCharSearchValues } from '@nodelinq/core/search/values';
import { createConcurrencyLimiter } from '@nodelinq/async/rate-limiting';
import { createResiliencePipeline, retry } from '@nodelinq/async/resilience';
import { createBufferBlock, sendAsync, receiveAsync } from '@nodelinq/async/dataflow';
import { fromChannelReader } from '@nodelinq/live/channels-bridge';
import { createSimdByteSearchValues } from '@nodelinq/parallel/search-simd';
import browserEslintPlugin from '@nodelinq/eslint-plugin/browser';

// 1. Default imports must not mutate global prototypes
assert.equal('$' in Array.prototype, false);
assert.equal('asEnumerable' in Array.prototype, false);
assert.equal('asAsync' in Linq.range(0, 1), false);
assert.equal('asParallel' in Linq.range(0, 1), false);

// 2. P0: Linq.range & Linq.repeat safe-integer checks
assert.throws(() => Linq.range(1.5, 2), RangeError);
assert.throws(() => Linq.range(Number.NaN, 2), RangeError);
assert.throws(() => Linq.range(Number.MAX_SAFE_INTEGER - 1, 4), RangeError);
assert.throws(() => Linq.repeat('x', 2.5), RangeError);

// 3. P0: NaN Policy A (order-independent)
assert.equal(Number.isNaN($([1, Number.NaN, 2]).min()), true);
assert.equal(Number.isNaN($([Number.NaN, 1, 2]).min()), true);
assert.equal(Number.isNaN($([1, Number.NaN, 2]).max()), true);
assert.equal(Number.isNaN($([Number.NaN, 1, 2]).max()), true);

// 4. P1: strictFloat emits warning without mutating bits
const warns = [];
process.on('warning', (w) => { if (w.code === 'NODELINQ_LOSSY_FLOAT') warns.push(w.message); });
const f32 = $([1e100]).to(Float32Array, { strictFloat: 'warn' });
await new Promise((r) => setImmediate(r));
assert.equal(f32[0], Infinity);
assert.equal(warns.length, 1);
assert.match(warns[0], /smoke\.mjs/);
assert.doesNotMatch(warns[0], /captureCallSite/);

// 5. Async & Parallel & ESLint plugin basic checks
assert.deepEqual(await async$([1, 2, 3]).where((x) => x > 1).toArray(), [2, 3]);
assert.deepEqual(await asyncFromBatches([[1, 2], [3, 4]]).where((x) => x % 2 === 0).toArray(), [2, 4]);
assert.deepEqual(await parallel$([1, 2, 3, 4]).where((x) => x % 2 === 0).toArray(), [2, 4]);
assert.ok(plugin.rules['lossy-integer-conversion']);
assert.ok(plugin.rules['lossy-float-conversion']);

// 5b. Queryable & Live smoke checks
const q = queryable('order_events').where((e) => e.status.eq('paid').and(e.total.gt(100))).take(10);
assert.equal(q.toSql('postgres').params.length, 3);
assert.equal(typeof toKyselyQuery, 'function');
assert.equal(typeof toDrizzleQuery, 'function');
const col = createLiveCollection((x) => x.id);
const minP = createLiveParam(1);
col.setMany([{ id: 1, v: 2 }, { id: 2, v: 0 }]);
const lv = col.live().withParam('min', minP).where((x, p) => x.v >= p.min).orderByDescending((x) => x.v).take(1).build();
assert.deepEqual(lv.snapshot().map((x) => x.id), [1]);
lv[Symbol.dispose]();
assert.equal(typeof createStagingOverlay, 'function');
assert.ok(generateKeyBetween('V', 'W') > 'V');
assert.equal(parseClipboardPayload({ text: 'a\\tb' }).format, 'tsv');

// 5c. Wave 1 autonomous subpaths (RingBuffer, TimeProvider/FakeTimeProvider, Channels, PeriodicTimer)
const rb = createRingBuffer(4);
rb.pushBack(10);
rb.pushBack(20);
assert.equal(rb.shift(), 10);
assert.equal(getSystemTimeProvider().timestampFrequency > 0, true);
const fakeClock = createFakeTimeProvider(1000);
let fired = false;
const timer = fakeClock.createTimer(() => { fired = true; }, null, 50, 0);
fakeClock.advance(50);
assert.equal(fired, true);
timer.dispose();
await delay(1, fakeClock);

const ch = createBoundedChannel(2, { fullMode: 'wait' });
assert.equal(ch.writer.tryWrite('hi'), true);
ch.writer.complete();
assert.equal(await ch.reader.readAsync(), 'hi');
await ch.reader.completion;
const chUnbounded = createUnboundedChannel();
chUnbounded.writer.complete();

const pt = createPeriodicTimer(100, { timeProvider: fakeClock });
const nextTick = pt.waitForNextTickAsync();
fakeClock.advance(100);
assert.equal(await nextTick, true);
pt.dispose();

// 5d. Waves 2-5 autonomous subpaths
const pq = createPriorityQueue({ numericPriority: true, initialItems: [['b', 2], ['a', 1]] });
assert.equal(pq.dequeue(), 'a');
const fd = createFrozenDictionary([['k', 42]]);
assert.equal(fd.get('k'), 42);
assert.equal(createCharSearchValues('ae').contains('a'), true);
const prio = createUnboundedPrioritizedChannel();
prio.writer.tryWrite(1);
prio.writer.complete();
assert.equal(await prio.reader.readAsync(), 1);
const lim = createConcurrencyLimiter({ permitLimit: 1 });
const lease = lim.attemptAcquire();
assert.equal(lease.isAcquired, true);
lease.dispose();
lim.dispose();
const resPipe = createResiliencePipeline(retry({ maxRetryAttempts: 1, timeProvider: fakeClock }));
assert.equal(await resPipe.execute(async () => 'ok'), 'ok');
const dfBuf = createBufferBlock();
await sendAsync(dfBuf, 7);
assert.equal(await receiveAsync(dfBuf), 7);
dfBuf.complete();
assert.equal(typeof fromChannelReader, 'function');
const simd = await createSimdByteSearchValues([10], { disableWasm: true });
assert.equal(simd.contains(10), true);
assert.equal(Object.keys(browserEslintPlugin.rules).length, 18);

// 6. Opt-in bridge & register entry points load cleanly
await import('@nodelinq/core/bridge');
await import('@nodelinq/async/register');
await import('@nodelinq/parallel/register');
assert.deepEqual([1, 2, 3].$.where((x) => x > 1).$, [2, 3]);
console.log('[PASS] All unpacked entry points and P0/P1 regression checks passed.');
`;
    writeFileSync(join(consumerDir, 'smoke.mjs'), smokeScript, 'utf8');
    execFileSync(process.execPath, ['smoke.mjs'], { cwd: consumerDir, stdio: 'inherit' });

    const consumerTs = `
import { $, Linq } from '@nodelinq/core';
import { async$, asyncFromBatches } from '@nodelinq/async';
import { parallel$ } from '@nodelinq/parallel';
import { queryable } from '@nodelinq/queryable';
import { createLiveCollection } from '@nodelinq/live';
import { generateKeyBetween, parseClipboardPayload } from '@nodelinq/grid';
import { createRingBuffer } from '@nodelinq/core/collections/ring-buffer';
import { getSystemTimeProvider } from '@nodelinq/core/time';
import { createFakeTimeProvider } from '@nodelinq/core/time/testing';
import { createBoundedChannel } from '@nodelinq/async/channels';
import { createPeriodicTimer } from '@nodelinq/async/timers';
import { createPriorityQueue } from '@nodelinq/core/collections/priority-queue';
import { createFrozenDictionary } from '@nodelinq/core/collections/frozen';
import { createCharSearchValues } from '@nodelinq/core/search/values';
import { createUnboundedPrioritizedChannel } from '@nodelinq/async/channels/prioritized';
import { createConcurrencyLimiter } from '@nodelinq/async/rate-limiting';
import { createResiliencePipeline, retry } from '@nodelinq/async/resilience';
import { createBufferBlock } from '@nodelinq/async/dataflow';
import { fromChannelReader } from '@nodelinq/live/channels-bridge';
import { createSimdByteSearchValues } from '@nodelinq/parallel/search-simd';
import { createWorkerTransformBlock } from '@nodelinq/parallel/dataflow-workers';
import browserPlugin from '@nodelinq/eslint-plugin/browser';

const a: number[] = $([1, 2, 3]).where((x) => x > 1).$;
const b: string = $('a b').where((c) => c !== ' ').$;
const c: Float32Array = $(new Float32Array([1])).to(Float32Array, { strictFloat: 'warn' });
const d: number[] = Linq.range(0, 3).$;
const e = async$([1, 2]).take(1);
const f = parallel$([1, 2]).where((x) => x > 0);
const g = queryable<{ id: number; status: string }>('orders').where((r) => r.status.eq('paid')).toSql('postgres');
const h = createLiveCollection<{ id: number }, number>((x) => x.id).live().build().snapshot();
const i: string = generateKeyBetween('V', 'W');
const j = parseClipboardPayload({ text: 'hello' }).format;
const rb = createRingBuffer<number>(8);
const tp = getSystemTimeProvider();
const ft = createFakeTimeProvider();
const bc = createBoundedChannel<string>(4);
const pt = createPeriodicTimer(100, { timeProvider: ft });
const pq = createPriorityQueue<string, number>();
const fd = createFrozenDictionary<string, number>([['x', 1]]);
const sv = createCharSearchValues('a');
const pc = createUnboundedPrioritizedChannel<number>();
const cl = createConcurrencyLimiter({ permitLimit: 1 });
const rp = createResiliencePipeline(retry());
const bb = createBufferBlock<number>();
const simdFn = createSimdByteSearchValues;
const wtbFn = createWorkerTransformBlock;
const br = fromChannelReader;
const bp = browserPlugin;
void [a, b, c, d, e, f, g, h, i, j, rb, tp, ft, bc, pt, pq, fd, sv, pc, cl, rp, bb, simdFn, wtbFn, br, bp];
`;
    writeFileSync(join(consumerDir, 'consumer.ts'), consumerTs, 'utf8');
    const nodeTypesRoot = resolve(process.cwd(), 'node_modules', '@types');
    writeFileSync(
      join(consumerDir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          target: 'ESNext',
          lib: ['ESNext'],
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          types: ['node'],
          typeRoots: [nodeTypesRoot],
          strict: true,
          noEmit: true,
          skipLibCheck: false,
        },
        include: ['consumer.ts'],
      }, null, 2),
      'utf8',
    );
    execFileSync(process.execPath, [tscBin, '-p', join(consumerDir, 'tsconfig.json')], { stdio: 'inherit' });
    console.log('[PASS] Consumer tsc --noEmit passed against real packaged .d.ts (skipLibCheck: false).');
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

main();
