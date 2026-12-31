import { createEffect, createSignal, onSettled } from 'solid-js';
import {
  createCoreSourceAdapter,
  createGridPipelineBuilder,
  createStagingOverlay,
  defineBatchStagingStage,
  defineCommitTransportStage,
  defineSanitizerStage,
  defineValidatorStage,
  generateKeyBetween,
  generateNKeysBetween,
  parseClipboardPayload,
  type BatchCommitReport,
  type RowError,
  type RowId,
  type StandardSchemaV1,
} from '@nodelinq/grid';
import { formatUsd, type OrderRecord } from '../data/fakeapi.ts';
import { DataGrid, type ErrorSimulationMode, type GridColumn } from '../grid/DataGrid.tsx';
import { CodePlayground } from '../lib/CodePlayground.tsx';

export interface GridTabProps {
  readonly orders: readonly OrderRecord[];
}

export function GridTab(props: GridTabProps) {
  const [baseRows, setBaseRows] = createSignal<OrderRecord[]>(
    props.orders.map((o) => ({ ...o })),
  );
  const [errorSimulationMode, setErrorSimulationMode] = createSignal<ErrorSimulationMode>('normal');
  const [lastPipelineNote, setLastPipelineNote] = createSignal<string>(
    'Edit cells inline, add a Ghost row, drag rows via ⋮⋮, hover a customer, or click Sample Paste (Ctrl+V).',
  );

  let nextIdCounter = 20_000;
  const overlay = createStagingOverlay<OrderRecord>();

  createEffect(
    () => props.orders,
    (orders) => {
      setBaseRows(orders.map((o) => ({ ...o })));
      overlay.discardAll();
      gridEngine.notify();
    },
  );

  const columns: readonly GridColumn<OrderRecord>[] = [
    { id: 'id', label: 'ID', type: 'number', editable: false, priority: 'primary' },
    {
      id: 'customer_name',
      label: 'Customer',
      type: 'text',
      editable: true,
      priority: 'primary',
      synonyms: ['customer', 'buyer', 'client'],
    },
    {
      id: 'product_title',
      label: 'Product',
      type: 'text',
      editable: true,
      priority: 'secondary',
      synonyms: ['item', 'title', 'sku'],
    },
    {
      id: 'status',
      label: 'Status',
      type: 'text',
      editable: true,
      priority: 'primary',
      options: ['pending', 'processing', 'paid', 'shipped', 'delivered', 'completed', 'refunded', 'cancelled'],
    },
    {
      id: 'total_cents',
      label: 'Total',
      type: 'number',
      editable: true,
      priority: 'primary',
      format: (v) => formatUsd(Number(v ?? 0)),
      synonyms: ['total', 'amount', 'price'],
    },
    {
      id: 'country_code',
      label: 'Country',
      type: 'text',
      editable: true,
      priority: 'tertiary',
      synonyms: ['country', 'region'],
    },
  ];

  const orderSchema: StandardSchemaV1<OrderRecord> = {
    '~standard': {
      version: 1,
      vendor: 'nodelinq-studio',
      validate(value) {
        const rec = value as Partial<OrderRecord>;
        const issues: { readonly message: string; readonly path?: readonly PropertyKey[] }[] = [];
        if (!rec.customer_name || String(rec.customer_name).trim().length === 0) {
          issues.push({ message: 'Customer name is required', path: ['customer_name'] });
        }
        if (typeof rec.total_cents !== 'number' || !Number.isFinite(rec.total_cents) || rec.total_cents < 0) {
          issues.push({ message: 'Total cents must be >= 0', path: ['total_cents'] });
        }
        return issues.length === 0 ? { value: rec as OrderRecord } : { issues };
      },
    },
  };

  const sanitizerStage = defineSanitizerStage<OrderRecord>('grid-demo-sanitizer', (batch) =>
    batch.map((m) =>
      m.kind === 'cell' && typeof m.nextValue === 'string'
        ? { ...m, nextValue: m.nextValue.trim() }
        : m,
    ),
  );

  const validatorStage = defineValidatorStage<OrderRecord>('grid-demo-validator', (batch) => {
    for (const m of batch) {
      if (m.kind === 'cell' && m.columnId === 'total_cents') {
        const n = Number(m.nextValue);
        if (!Number.isFinite(n) || n < 0) {
          throw new RangeError('total_cents must be a non-negative number.');
        }
      }
      if (m.kind === 'cell' && m.columnId === 'customer_name' && String(m.nextValue).trim().length === 0) {
        throw new RangeError('customer_name cannot be empty.');
      }
    }
    return batch;
  });

  const batcherStage = defineBatchStagingStage<OrderRecord>('grid-demo-batcher', (batch) => {
    const curRows = baseRows();
    for (const intent of batch) {
      if (intent.kind === 'cell') {
        const existing = curRows.find((r) => r.id === intent.rowId);
        const prev = existing ? (existing as unknown as Record<string, unknown>)[intent.columnId] : undefined;
        overlay.stageCell(intent.rowId, intent.columnId, prev, intent.nextValue);
      } else if (intent.kind === 'create') {
        overlay.stageCreate(intent.row, intent.rank ?? generateKeyBetween(null, null));
      } else if (intent.kind === 'delete') {
        overlay.stageDelete(intent.rowId);
      } else if (intent.kind === 'restore') {
        overlay.stageRestore(intent.rowId);
      } else if (intent.kind === 'reorder') {
        const delta = overlay.getDelta(intent.rowId);
        overlay.stageReorder(intent.rowId, delta?.rank ?? '', intent.nextRank);
      } else if (intent.kind === 'paste') {
        overlay.stageBatchPaste(intent.rows, intent.ranks);
      }
    }
    return { applied: batch.length, summary: overlay.getSummary() };
  });

  const commitTransportStage = defineCommitTransportStage<OrderRecord>('grid-demo-commit', () => {
    const deltas = Array.from(overlay.getAllDeltas().values());
    if (deltas.length === 0) return { committed: true };

    const succeededIds: RowId[] = [];
    const failed = new Map<RowId, RowError>();
    const partialMode = errorSimulationMode() === 'partial-207';

    let next = [...baseRows()];
    for (let i = 0; i < deltas.length; i++) {
      const d = deltas[i]!;
      if (partialMode && i === 0) {
        failed.set(d.id, { rowId: d.id, message: 'HTTP 207: Simulated stock lock conflict' });
        continue;
      }
      if (d.deleted) {
        next = next.filter((r) => r.id !== d.id);
      } else if (d.created && d.initial !== undefined) {
        const created: OrderRecord = {
          ...d.initial,
          code: d.initial.code || `ORD-${String(d.id)}`,
          country_code: d.initial.country_code || 'US',
          product_title: d.initial.product_title || 'Custom Item',
          status: d.initial.status || 'processing',
          created_at: d.initial.created_at || new Date().toISOString().slice(0, 10),
        };
        next = [created, ...next];
      } else if (d.cells.size > 0) {
        next = next.map((row) => {
          if (row.id !== d.id) return row;
          const patched = { ...row } as Record<string, unknown>;
          for (const [k, cell] of d.cells.entries()) {
            patched[k] = cell.after;
          }
          return patched as unknown as OrderRecord;
        });
      }
      succeededIds.push(d.id);
    }

    setBaseRows(next);
    const report: BatchCommitReport = { succeededIds, failed };
    overlay.applyPartialCommit(report);
    setLastPipelineNote(
      failed.size === 0
        ? `Committed ${String(succeededIds.length)} row(s) cleanly.`
        : `HTTP 207: Committed ${String(succeededIds.length)}, kept ${String(failed.size)} staged for retry.`,
    );
    return { committed: failed.size === 0, report, rows: next };
  });

  const gridEngine = createGridPipelineBuilder<OrderRecord>(overlay)
    .withSource(createCoreSourceAdapter(() => baseRows()))
    .withSanitizer(sanitizerStage)
    .withValidator(validatorStage)
    .withBatcher(batcherStage)
    .withCommitTransport(commitTransportStage)
    .build();

  onSettled(() => () => gridEngine.dispose());

  const resetGridDemo = () => {
    setBaseRows(props.orders.map((o) => ({ ...o })));
    overlay.discardAll();
    gridEngine.notify();
    setLastPipelineNote('Reset Grid staging overlay and synced base orders.');
  };

  return (
    <section id="panel-grid" role="tabpanel" aria-labelledby="tab-grid" class="tab-panel">
      <div class="tab-intro">
        <div>
          <h2>Adaptive DI Data Grid</h2>
          <p>Typestate DI read/write pipelines, Unit-of-Work staging, Base-62 DnD, Container Queries, and CWE-1236 Ctrl+V paste.</p>
        </div>
        <span class="pkg-name">@nodelinq/grid</span>
      </div>

      <div class="split-grid">
        <div class="surface-panel">
          <div class="controls-row" style={{ 'justify-content': 'space-between' }}>
            <span style={{ 'font-size': '12px', color: 'var(--ink-muted)' }}>{lastPipelineNote()}</span>
            <button type="button" class="btn btn-sm" onClick={resetGridDemo}>
              Reset Grid
            </button>
          </div>

          <DataGrid
            title="Adaptive Orders Grid (@nodelinq/grid)"
            columns={columns}
            engine={gridEngine}
            nextId={() => nextIdCounter++}
            schema={orderSchema}
            errorSimulationMode={errorSimulationMode}
            onErrorSimulationModeChange={setErrorSimulationMode}
            renderPreview={(row) => (
              <div>
                <strong>{row.code || `ORD-${String(row.id)}`}</strong>
                <div style={{ color: 'var(--ink-muted)', 'margin-top': '4px' }}>
                  Customer: {row.customer_name} ({row.country_code})
                </div>
                <div>Product: {row.product_title}</div>
                <div>
                  Total: <strong>{formatUsd(row.total_cents)}</strong> · Status: {row.status}
                </div>
              </div>
            )}
          />
        </div>

        <div class="surface-panel">
          <CodePlayground
            label="Try @nodelinq/grid live (Ctrl+Enter)"
            initialCode={`// Build a Typestate DI Grid engine without ./bridge
const overlay = createStagingOverlay();
const engine = createGridPipelineBuilder(overlay)
  // Wire @nodelinq/core source adapter (R1)
  .withSource(createCoreSourceAdapter(() => orders.slice(0, 5)))
  // Trim incoming string edits (W2 Sanitizer)
  .withSanitizer(defineSanitizerStage('trim', (batch) =>
    batch.map((m) =>
      m.kind === 'cell' && typeof m.nextValue === 'string'
        ? { ...m, nextValue: m.nextValue.trim() }
        : m,
    ),
  ))
  // Enforce business rules (W3 Validator)
  .withValidator(defineValidatorStage('non-negative', (batch) => {
    for (const m of batch) {
      if (m.kind === 'cell' && m.columnId === 'total_cents' && Number(m.nextValue) < 0) {
        throw new RangeError('Negative price blocked');
      }
    }
    return batch;
  }))
  // Record deltas into Unit-of-Work overlay (W4 Batcher)
  .withBatcher(defineBatchStagingStage('stage', (batch) => {
    for (const m of batch) {
      if (m.kind === 'cell') overlay.stageCell(m.rowId, m.columnId, null, m.nextValue);
    }
    return { applied: batch.length, summary: overlay.getSummary() };
  }))
  .build();

const firstId = orders[0]?.id ?? 1;
await engine.enqueueWrite([{ kind: 'cell', rowId: firstId, columnId: 'customer_name', nextValue: '  Ada Lovelace  ' }]);
const snapshot = engine.executeRead();
const pasted = parseClipboardPayload({ text: 'name,total\\nGrace,"1,250.50"' });
const ranks = generateNKeysBetween('a0', 'a1', 2);

engine.dispose();
return {
  editedName: snapshot.rows[0]?.data.customer_name,
  dirtySummary: snapshot.dirtySummary,
  parsedFormat: pasted.format,
  midpointRanks: ranks,
};`}
            scope={{
              createGridPipelineBuilder,
              createCoreSourceAdapter,
              createStagingOverlay,
              defineSanitizerStage,
              defineValidatorStage,
              defineBatchStagingStage,
              parseClipboardPayload,
              generateNKeysBetween,
              orders: props.orders,
            }}
          />
          <div class="callout">
            <code class="code-inline">@nodelinq/grid</code> enforces Read/Write DI stage ordering at compile time (Typestate) and runtime (<code class="code-inline">seal()</code>).
          </div>
        </div>
      </div>
    </section>
  );
}
