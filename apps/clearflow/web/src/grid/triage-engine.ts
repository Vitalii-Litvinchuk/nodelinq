/**
 * ClearFlow Operations Desk Grid Engine built on @nodelinq/grid + ./fractional + ./clipboard:
 * - Sealed Read/Write DI pipeline via createGridPipelineBuilder & createGridContainer
 * - Unit-of-Work StagingOverlay (Undo/Redo, HTTP 207 partial commits, rebaseOverBase)
 * - Base-62 fractional indexing for drag-and-drop rank reordering
 * - Multi-format Ctrl+V parser with CWE-1236 detection & Standard Schema v1 validation
 */

import {
  createCoreSourceAdapter,
  createGridContainer,
  createGridPipelineBuilder,
  createReadOnlyContextTrap,
  createStagingOverlay,
  defineBatchStagingStage,
  defineSanitizerStage,
  defineValidatorStage,
  detectHeaderAndMapColumns,
  neutralizeFormulaCell,
  validateClipboardRows,
  type BatchCommitReport,
  type ColumnDef,
  type GridDIContainer,
  type StandardSchemaV1,
  type StagingOverlay,
  type ValidatedClipboardImport,
} from '@nodelinq/grid';
import { parseClipboardPayload } from '@nodelinq/grid/clipboard';
import { generateKeyBetween, needsRebalance } from '@nodelinq/grid/fractional';
import type { ClearedOrderRecord, TriageRow } from '../../../shared/contracts.ts';
import {
  ExecutionSource,
  RebalanceAdvice,
  type OrderStatusKind,
  type RebalanceAdviceKind,
  type TriageDecisionKind,
} from '../../../shared/config.ts';

export const TRIAGE_COLUMNS: readonly ColumnDef<TriageRow>[] = [
  { id: 'id', label: 'Order ID', priority: 'primary', type: 'text', editable: false, synonyms: ['order', 'order_id'] },
  { id: 'customerName', label: 'Customer', priority: 'primary', type: 'text', editable: false, synonyms: ['customer', 'name'] },
  { id: 'country', label: 'Country', priority: 'secondary', type: 'text', editable: false, synonyms: ['geo', 'cc'] },
  { id: 'amountUsd', label: 'Amount ($)', priority: 'primary', type: 'number', editable: false, synonyms: ['amount', 'usd'] },
  { id: 'riskScore', label: 'Risk', priority: 'primary', type: 'number', editable: false, synonyms: ['risk', 'score'] },
  { id: 'status', label: 'Status', priority: 'primary', type: 'text', editable: true, synonyms: ['state'] },
  { id: 'decision', label: 'Decision', priority: 'primary', type: 'text', editable: true, synonyms: ['action', 'resolution'] },
  { id: 'note', label: 'Operator Note', priority: 'tertiary', type: 'text', editable: true, synonyms: ['notes', 'comment', 'reason'] },
];

const VALID_STATUSES = new Set<string>(['pending', 'approved', 'review', 'flagged', 'blocked', 'settled']);
const VALID_DECISIONS = new Set<string>(['approve', 'reject', 'escalate', 'hold']);

/** Map server ClearedOrderRecord into a flat grid TriageRow. */
export function toTriageRow(record: ClearedOrderRecord): TriageRow {
  return {
    id: record.id,
    merchantId: record.merchantId,
    customerName: record.customerName,
    country: record.country,
    amountUsd: Number((record.usdCents / 100).toFixed(2)),
    riskScore: record.riskScore,
    status: record.status,
    decision: record.decision,
    note: record.note,
    rank: record.rank,
    version: record.version,
    executionSource: record.executionSource,
    scanFlagsText: record.scanFlags.join(', '),
  };
}

export interface TriageEngineHandle {
  readonly container: GridDIContainer<TriageRow>;
  readonly rawOverlay: StagingOverlay<TriageRow>;
  applyServerCommitReport(report: BatchCommitReport): void;
  createDisplayCellTrap: typeof createReadOnlyContextTrap;
}

/** Assemble the sealed DI Read/Write pipeline over the current live row snapshot. */
export function createTriageEngine(getRows: () => readonly TriageRow[]): TriageEngineHandle {
  const overlay = createStagingOverlay<TriageRow>();

  const builder = createGridPipelineBuilder<TriageRow>(overlay)
    .withSource(createCoreSourceAdapter(getRows))
    .withSanitizer(
      defineSanitizerStage('trim-and-neutralize', (batch) =>
        batch.map((intent) => {
          if (intent.kind === 'cell' && intent.columnId === 'note' && typeof intent.nextValue === 'string') {
            return { ...intent, nextValue: neutralizeFormulaCell(intent.nextValue.trim()) };
          }
          if (intent.kind === 'cell' && typeof intent.nextValue === 'string') {
            return { ...intent, nextValue: intent.nextValue.trim().toLowerCase() };
          }
          return intent;
        }),
      ),
    )
    .withValidator(
      defineValidatorStage('validate-triage-fields', (batch) => {
        for (const intent of batch) {
          if (intent.kind === 'cell') {
            if (intent.columnId === 'status' && !VALID_STATUSES.has(String(intent.nextValue))) {
              throw new RangeError(`Invalid status: ${String(intent.nextValue)}`);
            }
            if (intent.columnId === 'decision' && !VALID_DECISIONS.has(String(intent.nextValue))) {
              throw new RangeError(`Invalid decision: ${String(intent.nextValue)}`);
            }
          }
        }
        return batch;
      }),
    )
    .withBatcher(
      defineBatchStagingStage('stage-into-overlay', (batch) => {
        const rowsById = new Map<string, TriageRow>();
        for (const row of getRows()) {
          rowsById.set(row.id, row);
        }
        for (const intent of batch) {
          stageSingleIntent(intent as TriageWriteIntentLike, rowsById, overlay);
        }
        return { applied: batch.length, summary: overlay.getSummary() };
      }),
    );

  const container = createGridContainer(builder.build());

  return {
    container,
    rawOverlay: overlay,
    applyServerCommitReport(report: BatchCommitReport): void {
      overlay.applyPartialCommit(report);
      container.engine.notify();
    },
    createDisplayCellTrap: createReadOnlyContextTrap,
  };
}

interface TriageWriteIntentLike {
  readonly kind: string;
  readonly rowId?: string | number;
  readonly columnId?: string;
  readonly nextValue?: unknown;
  readonly nextRank?: string;
}

function stageSingleIntent(
  intent: TriageWriteIntentLike,
  rowsById: ReadonlyMap<string, TriageRow>,
  overlay: StagingOverlay<TriageRow>,
): void {
  if (intent.kind === 'cell' && intent.rowId !== undefined && intent.columnId !== undefined) {
    const base = rowsById.get(String(intent.rowId));
    const prev = base ? (base as unknown as Record<string, unknown>)[intent.columnId] : undefined;
    overlay.stageCell(intent.rowId, intent.columnId, prev, intent.nextValue);
    return;
  }
  if (intent.kind === 'reorder' && intent.rowId !== undefined && intent.nextRank !== undefined) {
    const base = rowsById.get(String(intent.rowId));
    overlay.stageReorder(intent.rowId, base?.rank ?? 'a0', intent.nextRank);
  }
}

function collectTriageSchemaIssues(r: Partial<TriageRow>): Array<{ readonly message: string; readonly path?: readonly PropertyKey[] }> {
  const issues: Array<{ readonly message: string; readonly path?: readonly PropertyKey[] }> = [];
  if (!r.id || typeof r.id !== 'string') {
    issues.push({ message: 'Missing order id', path: ['id'] });
  }
  if (r.status !== undefined && !VALID_STATUSES.has(String(r.status))) {
    issues.push({ message: `Unknown status "${String(r.status)}"`, path: ['status'] });
  }
  if (r.decision !== undefined && !VALID_DECISIONS.has(String(r.decision))) {
    issues.push({ message: `Unknown decision "${String(r.decision)}"`, path: ['decision'] });
  }
  return issues;
}

function normalizeImportedRow(r: Partial<TriageRow>): TriageRow {
  return {
    id: String(r.id),
    merchantId: String(r.merchantId ?? 'imported'),
    customerName: String(r.customerName ?? ''),
    country: String(r.country ?? 'US'),
    amountUsd: Number(r.amountUsd ?? 0),
    riskScore: Number(r.riskScore ?? 0.5),
    status: (r.status ?? 'review') as OrderStatusKind,
    decision: (r.decision ?? 'hold') as TriageDecisionKind,
    note: String(r.note ?? ''),
    rank: String(r.rank ?? 'a0'),
    version: Number(r.version ?? 1),
    executionSource: r.executionSource ?? ExecutionSource.Partner,
    scanFlagsText: String(r.scanFlagsText ?? ''),
  };
}

const triageImportSchema: StandardSchemaV1<TriageRow> = {
  '~standard': {
    version: 1,
    vendor: 'clearflow',
    validate(value: unknown) {
      if (typeof value !== 'object' || value === null) {
        return { issues: [{ message: 'Row must be an object' }] };
      }
      const row = value as Partial<TriageRow>;
      const issues = collectTriageSchemaIssues(row);
      return issues.length > 0 ? { issues } : { value: normalizeImportedRow(row) };
    },
  },
};

/** Parse Excel / Google Sheets / CSV / TSV / JSON clipboard data with CWE-1236 defense. */
export async function parseAndValidateClipboard(
  text: string,
  html?: string,
): Promise<ValidatedClipboardImport<TriageRow>> {
  const parsed = parseClipboardPayload({ text, ...(html ? { html } : {}) });
  const mapped = detectHeaderAndMapColumns(parsed.matrix, TRIAGE_COLUMNS);
  return validateClipboardRows<TriageRow>(mapped.dataRows, mapped.mappings, TRIAGE_COLUMNS, {
    localeMode: 'auto',
    schema: triageImportSchema,
  });
}

/** Compute a base-62 fractional midpoint rank for drag-and-drop row reordering. */
export function computeReorderRank(
  prevRank: string | null,
  nextRank: string | null,
): { readonly rank: string; readonly rebalance: RebalanceAdviceKind } {
  const rank = generateKeyBetween(prevRank, nextRank);
  return {
    rank,
    rebalance: needsRebalance(rank) ? RebalanceAdvice.Required : RebalanceAdvice.NotNeeded,
  };
}
