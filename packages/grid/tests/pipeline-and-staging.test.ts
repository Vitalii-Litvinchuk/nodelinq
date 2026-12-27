import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLiveCollection } from '../../live/src/index.ts';
import {
  compareRankedRows,
  createCoreSourceAdapter,
  createGridContainer,
  createGridPipelineBuilder,
  createLiveSourceAdapter,
  createReadOnlyContextTrap,
  createStagingOverlay,
  generateKeyBetween,
  generateNKeysBetween,
  GridRenderMutationError,
  needsRebalance,
  PipelineInvariantError,
  ReadStageRank,
  sealGridStages,
  WriteStageRank,
  type BatchStagingStage,
  type CellRenderContext,
  type SanitizedBatch,
  type SanitizerStage,
  type StagedBatch,
  type ValidatedBatch,
  type ValidatorStage,
} from '../src/index.ts';

interface OrderRow {
  readonly id: number;
  readonly status: string;
  readonly total: number;
  readonly rank?: string;
}

describe('@nodelinq/grid — fractional indexing', () => {
  it('maintains strict ascending lexicographical order across 500 midpoint splits', () => {
    const keys = generateNKeysBetween(null, null, 10);
    assert.equal(keys.length, 10);
    for (let i = 1; i < keys.length; i++) {
      assert.ok(keys[i - 1]! < keys[i]!, `expected ${keys[i - 1]!} < ${keys[i]!}`);
    }

    let lo = keys[3]!;
    const hi = keys[4]!;
    for (let step = 0; step < 500; step++) {
      const mid = generateKeyBetween(lo, hi);
      assert.ok(lo < mid && mid < hi, `step ${String(step)}: ${lo} < ${mid} < ${hi}`);
      assert.equal(mid.endsWith('0'), false);
      lo = mid;
    }

    assert.equal(needsRebalance('a'.repeat(65)), true);
    assert.equal(needsRebalance('V1'), false);

    const tie = [{ rank: 'V', id: 2 }, { rank: 'V', id: 1 }].sort(compareRankedRows);
    assert.deepEqual(tie.map((r) => r.id), [1, 2]);
  });

  it('rejects invalid bounds with RangeError', () => {
    assert.throws(() => generateKeyBetween('W', 'V'), RangeError);
    assert.throws(() => generateNKeysBetween(null, null, -1), RangeError);
  });
});

describe('@nodelinq/grid — StagingOverlay Unit of Work', () => {
  it('tracks cell deltas, inverse Undo/Redo, 207 partial commits, and rebase conflicts', () => {
    const overlay = createStagingOverlay<OrderRow>();
    const base: OrderRow[] = [
      { id: 1, status: 'pending', total: 100 },
      { id: 2, status: 'paid', total: 200 },
    ];

    overlay.stageCell(1, 'status', 'pending', 'paid');
    overlay.stageCell(1, 'total', 100, 150);
    overlay.stageCreate({ id: 3, status: 'new', total: 300 }, 'z');
    overlay.stageDelete(2);

    assert.deepEqual(overlay.getSummary(), { created: 1, updated: 1, deleted: 1 });

    // Undo delete(2)
    assert.equal(overlay.undo(), true);
    assert.equal(overlay.getSummary().deleted, 0);
    // Redo delete(2)
    assert.equal(overlay.redo(), true);
    assert.equal(overlay.getSummary().deleted, 1);

    const merged = overlay.mergeWithBase(base, (_r, idx) => String(idx));
    assert.equal(merged.length, 3);
    assert.equal(merged[0]!.data.status, 'paid');
    assert.equal(merged[0]!.data.total, 150);
    assert.equal(merged[1]!.isStagedDeleted, true);
    assert.equal(merged[2]!.isStagedNew, true);

    // Partial commit (207 Multi-Status): id=1 succeeds, id=3 fails validation on server
    overlay.applyPartialCommit({
      succeededIds: [1],
      failed: new Map([[3, { rowId: 3, message: 'Duplicate code' }]]),
    });
    assert.equal(overlay.getDelta(1), undefined);
    assert.equal(overlay.getError(3)?.message, 'Duplicate code');

    // Rebase detects conflict on same cell modified remotely, allows disjoint cell changes
    overlay.stageCell(2, 'status', 'paid', 'refunded');
    const conflicts = overlay.rebaseOverBase([
      { id: 1, status: 'paid', total: 150 },
      { id: 2, status: 'cancelled', total: 250 }, // remote changed status -> conflict on (2, status)
    ]);
    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0]!.rowId, 2);
    assert.equal(conflicts[0]!.columnId, 'status');
  });

  it('pastes batches as a single atomic Undo step', () => {
    const overlay = createStagingOverlay<OrderRow>();
    overlay.stageBatchPaste(
      [
        { id: 10, status: 'paid', total: 50 },
        { id: 11, status: 'paid', total: 60 },
      ],
      ['V', 'W'],
    );
    assert.equal(overlay.getSummary().created, 2);
    assert.equal(overlay.undo(), true);
    assert.equal(overlay.getSummary().created, 0);
  });
});

describe('@nodelinq/grid — DI Pipeline Kernel, seal() & DEV traps', () => {
  it('enforces stage rank order and blocks no-op sanitizer bypass in seal()', () => {
    assert.throws(
      () =>
        sealGridStages(
          [
            { __stageRank: ReadStageRank.Query, name: 'q', execute: (x) => x },
            { __stageRank: ReadStageRank.Source, name: 's', execute: (x) => x },
          ],
          [],
        ),
      PipelineInvariantError,
    );

    assert.throws(
      () =>
        sealGridStages(
          [{ __stageRank: ReadStageRank.Source, name: 's', execute: (x) => x }],
          [
            { __stageRank: WriteStageRank.Sanitizer, name: 'evil-noop', execute: (x) => x },
            { __stageRank: WriteStageRank.Validator, name: 'v', execute: (x) => x },
            { __stageRank: WriteStageRank.BatchStaging, name: 'b', execute: (x) => x },
          ],
        ),
      PipelineInvariantError,
    );
  });

  it('executes Read/Write DI pipelines over @nodelinq/live and disposes cleanly', async () => {
    const col = createLiveCollection<OrderRow, number>((r) => r.id);
    col.setMany([
      { id: 1, status: 'pending', total: 100 },
      { id: 2, status: 'paid', total: 250 },
    ]);
    const view = col.live().orderBy((r) => r.id).build();

    const overlay = createStagingOverlay<OrderRow>();
    const sanitizer: SanitizerStage<OrderRow> = {
      __stageRank: WriteStageRank.Sanitizer,
      name: 'trim-sanitizer',
      execute: (batch) =>
        batch.map((m) =>
          m.kind === 'cell' && typeof m.nextValue === 'string' ? { ...m, nextValue: m.nextValue.trim() } : m,
        ) as unknown as SanitizedBatch<OrderRow>,
    };
    const validator: ValidatorStage<OrderRow> = {
      __stageRank: WriteStageRank.Validator,
      name: 'nonneg-validator',
      execute: (batch) => batch as unknown as ValidatedBatch<OrderRow>,
    };
    const batcher: BatchStagingStage<OrderRow> = {
      __stageRank: WriteStageRank.BatchStaging,
      name: 'overlay-batcher',
      execute: (batch) => {
        for (const intent of batch) {
          if (intent.kind === 'cell') {
            const cur = col.get(intent.rowId as number);
            if (cur) {
              overlay.stageCell(intent.rowId, intent.columnId, (cur as unknown as Record<string, unknown>)[intent.columnId], intent.nextValue);
            }
          }
        }
        return { applied: batch.length, summary: overlay.getSummary() } as unknown as StagedBatch<OrderRow>;
      },
    };

    const engine = createGridPipelineBuilder<OrderRow>(overlay)
      .withSource(createLiveSourceAdapter(() => view.snapshot()))
      .withSanitizer(sanitizer)
      .withValidator(validator)
      .withBatcher(batcher)
      .build();

    using container = createGridContainer(engine);
    await container.engine.enqueueWrite([{ kind: 'cell', rowId: 1, columnId: 'status', nextValue: '  paid  ' }]);
    const snap = container.engine.executeRead();
    assert.equal(snap.rows[0]!.data.status, 'paid');
    assert.equal(snap.dirtySummary.updated, 1);

    // Core adapter also works identically
    const coreSnap = createGridPipelineBuilder<OrderRow>()
      .withSource(createCoreSourceAdapter(() => [{ id: 9, status: 'ok', total: 90 }]))
      .withSanitizer(sanitizer)
      .withValidator(validator)
      .withBatcher(batcher)
      .build()
      .executeRead();
    assert.equal(coreSnap.rows[0]!.id, 9);

    view.dispose();
  });

  it('throws GridRenderMutationError in dev mode when CellRenderContext is mutated', () => {
    const rawCtx: CellRenderContext<OrderRow, string> = {
      row: { id: 1, status: 'paid', total: 100 },
      rowId: 1,
      value: 'paid',
      formattedValue: 'paid',
      columnId: 'status',
      viewMode: 'table',
      state: {
        isSelected: false,
        isFocused: true,
        isDirty: false,
        isStagedNew: false,
        isStagedDeleted: false,
      },
    };
    const trapped = createReadOnlyContextTrap(rawCtx);
    assert.throws(() => {
      (trapped.row as { status: string }).status = 'hacked';
    }, GridRenderMutationError);
  });
});
