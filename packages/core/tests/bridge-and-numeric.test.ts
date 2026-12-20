import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { installBridge, uninstallBridge } from '../src/bridge/bridge-installer.ts';
import { BRIDGE_CONFIG } from '../src/config/linq.config.ts';
import { BridgeConflictError, BridgeVersionError, NumericLossError, NumericPolicy, asEnumerable } from '../src/core/index.ts';

afterEach(() => {
  uninstallBridge();
});

describe('Opt-in Bridge', () => {
  it('installs non-enumerable named properties and preserves Object.keys / for..in', () => {
    const report = installBridge({ lift: asEnumerable });
    assert.equal(report.alreadyInstalled, 'no');
    assert.ok(report.installedOn.length >= 12);

    const arr = [3, 1, 2] as number[] & { $: any; asEnumerable(): any };
    assert.deepEqual(Object.keys(arr), ['0', '1', '2']);
    const seenKeys: string[] = [];
    for (const k in arr) {
      seenKeys.push(k);
    }
    assert.deepEqual(seenKeys, ['0', '1', '2']);

    assert.deepEqual(arr.$.where((x: number) => x > 1).orderBy((x: number) => x).$, [2, 3]);
    const shallowCopy = arr.$.$;
    assert.deepEqual(shallowCopy, arr);
    assert.notEqual(shallowCopy, arr);
    assert.equal(('hello' as string & { $: any }).$.reverse().$, 'olleh');
    assert.deepEqual([...(new Set([1, 2, 3]) as Set<number> & { $: any }).$.where((x: number) => x !== 2).$], [1, 3]);
    assert.deepEqual(
      [...(new Map([['a', 1]]) as Map<string, number> & { $: any }).$.select(([k, v]: readonly [string, number]) => [k, v + 1]).$.entries()],
      [['a', 2]],
    );

    const idempotent = installBridge({ lift: asEnumerable });
    assert.equal(idempotent.alreadyInstalled, 'yes');
  });

  it('supports setter shadowing when user code assigns arr.$ = value', () => {
    installBridge({ lift: asEnumerable });
    const arr = [1, 2, 3];
    (arr as unknown as { $: unknown }).$ = { custom: true };
    assert.deepEqual((arr as unknown as { $: unknown }).$, { custom: true });
    assert.deepEqual(Object.getOwnPropertyDescriptor(arr, '$')?.enumerable, true);
  });

  it('never overwrites conflicting native properties and throws in strict mode', () => {
    const fakeProto: Record<string, unknown> = { $: () => 'native' };
    assert.throws(
      () => installBridge({ targets: [fakeProto], onConflict: 'throw', lift: asEnumerable }),
      BridgeConflictError,
    );
    uninstallBridge();
    assert.equal(typeof fakeProto.$, 'function');

    const warnings: Array<{ code?: string; message: string }> = [];
    const onWarning = (w: Error & { code?: string }) => warnings.push({ code: w.code, message: w.message });
    process.on('warning', onWarning);
    try {
      const report = installBridge({ targets: [fakeProto], onConflict: 'warn', lift: asEnumerable });
      assert.equal(report.conflicts.length, 1);
      assert.equal(fakeProto.$ instanceof Function, true);
    } finally {
      process.off('warning', onWarning);
    }
  });

  it('rejects mismatched bridge versions on globalThis', () => {
    const marker = Symbol.for(BRIDGE_CONFIG.globalSymbolKey);
    (globalThis as Record<symbol, unknown>)[marker] = {
      version: '99.0.0',
      operatorName: '$',
      records: [],
      asFn: () => undefined,
      getterFn: () => undefined,
    };
    try {
      assert.throws(() => installBridge({ lift: asEnumerable }), BridgeVersionError);
    } finally {
      Reflect.deleteProperty(globalThis, marker);
    }
  });

  it('uninstallBridge cleanly removes installed descriptors', () => {
    installBridge({ lift: asEnumerable });
    assert.equal('$' in Array.prototype, true);
    uninstallBridge();
    assert.equal('$' in Array.prototype, false);
    assert.equal('asEnumerable' in Array.prototype, false);
  });
});

describe('Lossy Integer Warnings & NumericPolicy', () => {
  it('emits NODELINQ_LOSSY_INTEGER once per call site in dev mode and respects explicit policies', async () => {
    installBridge({ lift: asEnumerable });
    const warnings: Array<{ code?: string; message: string }> = [];
    const onWarning = (w: Error & { code?: string }) => {
      warnings.push({ code: w.code, message: w.message });
    };
    process.on('warning', onWarning);
    try {
      const ints = new Int32Array([1, 2, 3]) as Int32Array & { $: any };
      const triggerOnce = () => ints.$.select((x: number) => x * 1.5).$;
      const first = triggerOnce();
      const second = triggerOnce();
      assert.deepEqual([...first], [1, 3, 4]);
      assert.deepEqual([...second], [1, 3, 4]);
      await new Promise((resolve) => setImmediate(resolve));
      const lossy = warnings.filter((w) => w.code === BRIDGE_CONFIG.warningCodeLossyInteger);
      assert.equal(lossy.length, 1);

      const prevCount = lossy.length;
      assert.deepEqual([...ints.$.select((x: number) => x * 1.5).numeric(NumericPolicy.Round).$], [2, 3, 5]);
      assert.deepEqual([...ints.$.select((x: number) => x * 1.5).numeric(NumericPolicy.Floor).$], [1, 3, 4]);
      assert.deepEqual([...ints.$.select((x: number) => x * 1.5).numeric(NumericPolicy.Ceil).$], [2, 3, 5]);
      assert.deepEqual([...ints.$.select((x: number) => x * 1.5).numeric(NumericPolicy.Truncate).$], [1, 3, 4]);

      const bytes = new Uint8Array([10, 200]) as Uint8Array & { $: any };
      assert.deepEqual([...bytes.$.select((x: number) => x + 100).numeric(NumericPolicy.Clamp).$], [110, 255]);

      assert.throws(
        () => ints.$.select((x: number) => x * 1.5).numeric(NumericPolicy.Throw).$,
        NumericLossError,
      );

      await new Promise((resolve) => setImmediate(resolve));
      const after = warnings.filter((w) => w.code === BRIDGE_CONFIG.warningCodeLossyInteger);
      assert.equal(after.length, prevCount);
    } finally {
      process.off('warning', onWarning);
    }
  });
});
