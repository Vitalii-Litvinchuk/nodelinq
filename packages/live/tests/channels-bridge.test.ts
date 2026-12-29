import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createUnboundedChannel } from '../../async/src/channels/index.ts';
import { fromChannelReader } from '../src/channels-bridge/index.ts';
import { createLiveCollection } from '../src/index.ts';

interface MetricRow {
  readonly id: string;
  readonly score: number;
}

describe('@nodelinq/live/channels-bridge (Wave 4)', () => {
  it('burst-drains buffered ChannelReader items via tryRead() into a single LiveCollection batch()', async () => {
    const ch = createUnboundedChannel<MetricRow>();
    const col = createLiveCollection<MetricRow, string>((r) => r.id);
    const view = col.live().orderByDescending((r) => r.score).build();

    let notifications = 0;
    const unsub = view.subscribe(() => {
      notifications++;
    });

    // Queue 5 items synchronously before async iterator advances
    ch.writer.tryWrite({ id: 'm1', score: 10 });
    ch.writer.tryWrite({ id: 'm2', score: 50 });
    ch.writer.tryWrite({ id: 'm3', score: 30 });
    ch.writer.tryWrite({ id: 'm4', score: 40 });
    ch.writer.tryWrite({ id: 'm5', score: 20 });
    ch.writer.complete();

    const bridge = fromChannelReader(ch.reader, col);
    try {
      await bridge.done;
      assert.deepEqual(
        view.snapshot().map((x) => x.id),
        ['m2', 'm4', 'm3', 'm5', 'm1'],
      );
      // One burst drained cleanly without 5 separate UI invalidations
      assert.equal(notifications, 1);
    } finally {
      bridge.dispose();
      unsub();
      view.dispose();
    }
  });
});
