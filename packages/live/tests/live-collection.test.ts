import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLiveCollection, createLiveParam } from '../src/index.ts';
import { coalesceDeltas } from '../src/delta-coalescer.ts';

interface Order {
  id: string;
  status: 'pending' | 'paid' | 'cancelled';
  country: string;
  total: number;
  risk: number;
}

describe('@nodelinq/live', () => {
  it('coalesces insert/update/delete deltas inside batch()', () => {
    const out = coalesceDeltas<Order, string>([
      { kind: 'insert', key: 'a', next: { id: 'a', status: 'pending', country: 'UA', total: 10, risk: 0.1 } },
      { kind: 'update', key: 'a', prev: { id: 'a', status: 'pending', country: 'UA', total: 10, risk: 0.1 }, next: { id: 'a', status: 'paid', country: 'UA', total: 20, risk: 0.2 } },
      { kind: 'insert', key: 'b', next: { id: 'b', status: 'pending', country: 'PL', total: 5, risk: 0.1 } },
      { kind: 'delete', key: 'b', prev: { id: 'b', status: 'pending', country: 'PL', total: 5, risk: 0.1 } },
      { kind: 'update', key: 'c', prev: { id: 'c', status: 'pending', country: 'DE', total: 1, risk: 0 }, next: { id: 'c', status: 'paid', country: 'DE', total: 2, risk: 0 } },
      { kind: 'delete', key: 'c', prev: { id: 'c', status: 'paid', country: 'DE', total: 2, risk: 0 } },
    ]);
    assert.equal(out.length, 2);
    assert.equal(out[0]?.kind, 'insert');
    assert.equal(out[0]?.key, 'a');
    if (out[0]?.kind === 'insert') {
      assert.equal(out[0].next.total, 20);
    }
    assert.equal(out[1]?.kind, 'delete');
    assert.equal(out[1]?.key, 'c');
  });

  it('suppresses notifications and keeps snapshot reference stable when mutations fall outside Top-K', () => {
    const orders = createLiveCollection<Order, string>((o) => o.id);
    const items: Order[] = Array.from({ length: 200 }, (_, i) => ({
      id: `o-${String(i).padStart(3, '0')}`,
      status: 'paid',
      country: i % 2 === 0 ? 'UA' : 'PL',
      total: (200 - i) * 100,
      risk: 0.2,
    }));
    orders.setMany(items);

    const view = orders
      .live()
      .where((o) => o.status === 'paid')
      .orderByDescending((o) => o.total)
      .take(5)
      .select((o) => ({ id: o.id, total: o.total }))
      .build();

    try {
      let notifications = 0;
      const initialSnap = view.snapshot();
      assert.equal(initialSnap.length, 5);
      assert.equal(initialSnap[0]?.id, 'o-000');
      view.subscribe(() => {
        notifications++;
      });

      // Mutate item far outside Top-5 (does not enter Top-5)
      orders.patch('o-150', { total: 5_001 });
      assert.equal(notifications, 0);
      assert.equal(view.snapshot(), initialSnap);

      // Promote item into Top-5
      orders.patch('o-150', { total: 999_999 });
      assert.equal(notifications, 1);
      assert.notEqual(view.snapshot(), initialSnap);
      assert.equal(view.snapshot()[0]?.id, 'o-150');

      // Batch multiple changes into a single notification
      orders.batch(() => {
        orders.patch('o-150', { status: 'cancelled' });
        orders.patch('o-001', { total: 500_000 });
      });
      assert.equal(notifications, 2);
      assert.equal(view.snapshot()[0]?.id, 'o-001');
    } finally {
      view[Symbol.dispose]();
    }
  });

  it('updates reactively on LiveParam changes and supports countBy / groupBy / aggregateBy', () => {
    const orders = createLiveCollection<Order, string>((o) => o.id);
    const minRisk = createLiveParam(0.8);
    orders.setMany([
      { id: '1', status: 'pending', country: 'UA', total: 100, risk: 0.9 },
      { id: '2', status: 'pending', country: 'UA', total: 200, risk: 0.5 },
      { id: '3', status: 'pending', country: 'PL', total: 300, risk: 0.95 },
    ]);

    const view = orders
      .live()
      .withParam('minRisk', minRisk)
      .where((o, p) => o.risk >= p.minRisk)
      .orderByDescending((o) => o.total)
      .build();
    const counts = orders.live().countBy((o) => o.country);
    const sums = orders.live().aggregateBy((o) => o.country, 0, (acc, o) => acc + o.total);
    const groups = orders.live().groupBy((o) => o.country);

    try {
      assert.deepEqual(view.snapshot().map((o) => o.id), ['3', '1']);
      assert.deepEqual(view.asEnumerable().select((o) => o.id).$, ['3', '1']);

      minRisk.set(0.92);
      assert.deepEqual(view.snapshot().map((o) => o.id), ['3']);

      assert.equal(counts.snapshot().get('UA'), 2);
      assert.equal(counts.snapshot().get('PL'), 1);

      assert.equal(sums.snapshot().get('UA'), 300);
      assert.equal(sums.snapshot().get('PL'), 300);

      assert.equal(groups.snapshot().get('UA')?.length, 2);
    } finally {
      view[Symbol.dispose]();
      counts[Symbol.dispose]();
      sums[Symbol.dispose]();
      groups[Symbol.dispose]();
    }
  });

  it('emits initial and subsequent snapshots via async changes(signal) and cleans up on dispose()', async () => {
    const orders = createLiveCollection<Order, string>((o) => o.id);
    orders.set({ id: '1', status: 'paid', country: 'UA', total: 10, risk: 0.1 });

    const view = orders.live().orderBy((o) => o.total).build();
    try {
      const ac = new AbortController();
      const seen: number[] = [];

      const reader = (async () => {
        for await (const snap of view.changes(ac.signal)) {
          seen.push(snap.length);
          if (seen.length === 2) {
            ac.abort();
          }
        }
      })();

      await new Promise((r) => setImmediate(r));
      orders.set({ id: '2', status: 'paid', country: 'PL', total: 20, risk: 0.2 });
      await reader;
      assert.deepEqual(seen, [1, 2]);
    } finally {
      view[Symbol.dispose]();
    }
  });

  it('stops receiving updates after dispose() / Symbol.dispose()', () => {
    const orders = createLiveCollection<Order, string>((o) => o.id);
    const view = orders.live().build();
    let calls = 0;
    view.subscribe(() => {
      calls++;
    });
    orders.set({ id: '1', status: 'paid', country: 'UA', total: 10, risk: 0.1 });
    assert.equal(calls, 1);

    view.dispose();
    orders.set({ id: '2', status: 'paid', country: 'UA', total: 20, risk: 0.1 });
    assert.equal(calls, 1);
  });
});
