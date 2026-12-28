/**
 * Pure TypeScript contracts for @nodelinq/grid (zero runtime emissions).
 */

import type { Seq, ArrayShape } from '@nodelinq/core';

export type RowId = string | number;
export type ColumnId = string;
export type ViewMode = 'table' | 'cards';
export type ColumnPriority = 'primary' | 'secondary' | 'tertiary';
export type LocaleNumberMode = 'auto' | 'us' | 'eu';

declare const GRID_BRAND: unique symbol;
export type Brand<T, Name extends string> = T & { readonly [GRID_BRAND]: Name };

export type DeepReadonly<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends readonly (infer U)[]
    ? readonly DeepReadonly<U>[]
    : T extends object
      ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
      : T;

export interface GridRowView<TRow extends object> {
  readonly id: RowId;
  readonly rank: string;
  readonly data: TRow;
  readonly isDirty: boolean;
  readonly isStagedNew: boolean;
  readonly isStagedDeleted: boolean;
  readonly isPending: boolean;
  readonly validationError?: string;
}

export type RawCollection<TRow extends object> = Brand<readonly TRow[], 'RawCollection'>;
export type MergedCollection<TRow extends object> = Brand<readonly GridRowView<TRow>[], 'MergedCollection'>;
export type QueriedSequence<TRow extends object> = Brand<readonly GridRowView<TRow>[], 'QueriedSequence'>;
export type WindowedSlice<TRow extends object> = Brand<{
  readonly items: readonly GridRowView<TRow>[];
  readonly totalCount: number;
  readonly offset: number;
}, 'WindowedSlice'>;

export type FrozenGridSnapshot<TRow extends object> = Brand<Readonly<{
  readonly rows: readonly DeepReadonly<GridRowView<TRow>>[];
  readonly totalCount: number;
  readonly offset: number;
  readonly dirtySummary: StagingSummary;
}>, 'FrozenGridSnapshot'>;

export interface CellDelta {
  readonly before: unknown;
  readonly after: unknown;
}

export interface StagedRowDelta<TRow extends object> {
  readonly id: RowId;
  readonly created: boolean;
  readonly deleted: boolean;
  readonly rank?: string;
  readonly initial?: TRow;
  readonly cells: Map<ColumnId, CellDelta>;
}

export interface StagingSummary {
  readonly created: number;
  readonly updated: number;
  readonly deleted: number;
}

export interface RowError {
  readonly rowId: RowId;
  readonly message: string;
  readonly columnId?: ColumnId;
}

export interface BatchCommitReport {
  readonly succeededIds: readonly RowId[];
  readonly failed: ReadonlyMap<RowId, RowError>;
}

export interface ConflictEntry {
  readonly rowId: RowId;
  readonly columnId: ColumnId;
  readonly baseValue: unknown;
  readonly stagedValue: unknown;
  readonly incomingValue: unknown;
}

export interface InverseCommand {
  readonly label: string;
  readonly undo: () => void;
  readonly redo: () => void;
}

export type MutationIntent<TRow extends object> =
  | { readonly kind: 'cell'; readonly rowId: RowId; readonly columnId: ColumnId; readonly nextValue: unknown }
  | { readonly kind: 'create'; readonly row: TRow; readonly rank?: string }
  | { readonly kind: 'delete'; readonly rowId: RowId }
  | { readonly kind: 'restore'; readonly rowId: RowId }
  | { readonly kind: 'reorder'; readonly rowId: RowId; readonly nextRank: string }
  | { readonly kind: 'paste'; readonly rows: readonly TRow[]; readonly ranks: readonly string[] };

export type RawMutationBatch<TRow extends object> = Brand<readonly MutationIntent<TRow>[], 'RawMutationBatch'>;
export type SanitizedBatch<TRow extends object> = Brand<readonly MutationIntent<TRow>[], 'SanitizedBatch'>;
export type ValidatedBatch<TRow extends object> = Brand<readonly MutationIntent<TRow>[], 'ValidatedBatch'>;
export type StagedBatch<TRow extends object> = Brand<{
  readonly applied: number;
  readonly summary: StagingSummary;
}, 'StagedBatch'>;

export type WriteReceipt<TRow extends object> = Brand<{
  readonly committed: boolean;
  readonly report?: BatchCommitReport;
  readonly rows?: readonly TRow[];
}, 'WriteReceipt'>;

export type SealedWriteResult<TRow extends object> = Brand<{
  readonly ok: boolean;
  readonly receipt: WriteReceipt<TRow>;
  readonly announcement: string;
}, 'SealedWriteResult'>;

export interface CellRenderContext<TRow extends object, TValue = unknown> {
  readonly row: DeepReadonly<TRow>;
  readonly rowId: RowId;
  readonly value: DeepReadonly<TValue>;
  readonly formattedValue: string;
  readonly columnId: ColumnId;
  readonly viewMode: ViewMode;
  readonly state: Readonly<{
    readonly isSelected: boolean;
    readonly isFocused: boolean;
    readonly isDirty: boolean;
    readonly isStagedNew: boolean;
    readonly isStagedDeleted: boolean;
    readonly validationError?: string;
  }>;
}

export interface ColumnDef<TRow extends object> {
  readonly id: keyof TRow & string;
  readonly label: string;
  readonly priority: ColumnPriority;
  readonly type: 'text' | 'number' | 'boolean';
  readonly editable?: boolean;
  readonly sortable?: boolean;
  readonly widthPx?: number;
  readonly synonyms?: readonly string[];
}

export interface StandardSchemaV1<TInput = unknown, TOutput = TInput> {
  readonly '~standard': {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (
      value: unknown,
    ) =>
      | { readonly value: TOutput; readonly issues?: undefined }
      | { readonly issues: readonly { readonly message: string; readonly path?: readonly PropertyKey[] }[] }
      | Promise<
          | { readonly value: TOutput; readonly issues?: undefined }
          | { readonly issues: readonly { readonly message: string; readonly path?: readonly PropertyKey[] }[] }
        >;
  };
}

export interface ReadStageBase<TIn, TOut, TRank extends number> {
  readonly __stageRank: TRank;
  readonly name: string;
  execute(input: TIn): TOut;
}

export interface WriteStageBase<TIn, TOut, TRank extends number> {
  readonly __stageRank: TRank;
  readonly name: string;
  execute(input: TIn): TOut | Promise<TOut>;
}

export type SourceAdapter<TRow extends object> = ReadStageBase<void, RawCollection<TRow>, 10>;
export type OverlayMergerStage<TRow extends object> = ReadStageBase<RawCollection<TRow>, MergedCollection<TRow>, 20>;
export type QueryStage<TRow extends object> = ReadStageBase<MergedCollection<TRow>, QueriedSequence<TRow>, 30>;
export type ViewportStage<TRow extends object> = ReadStageBase<QueriedSequence<TRow>, WindowedSlice<TRow>, 40>;
export type ViewModelProjector<TRow extends object> = ReadStageBase<WindowedSlice<TRow>, FrozenGridSnapshot<TRow>, 50>;

export type InputIngressStage<TRow extends object> = WriteStageBase<readonly MutationIntent<TRow>[], RawMutationBatch<TRow>, 10>;
export type SanitizerStage<TRow extends object> = WriteStageBase<RawMutationBatch<TRow>, SanitizedBatch<TRow>, 20>;
export type ValidatorStage<TRow extends object> = WriteStageBase<SanitizedBatch<TRow>, ValidatedBatch<TRow>, 30>;
export type BatchStagingStage<TRow extends object> = WriteStageBase<ValidatedBatch<TRow>, StagedBatch<TRow>, 40>;
export type CommitTransportStage<TRow extends object> = WriteStageBase<StagedBatch<TRow>, WriteReceipt<TRow>, 50>;
export type TelemetryAndA11yStage<TRow extends object> = WriteStageBase<WriteReceipt<TRow>, SealedWriteResult<TRow>, 60>;

export interface PipelineFlags {
  readonly source: boolean;
  readonly sanitizer: boolean;
  readonly validator: boolean;
  readonly batcher: boolean;
}

export type SealedStagingOverlay<TRow extends object> = Omit<
  StagingOverlay<TRow>,
  | 'stageCell'
  | 'stageCreate'
  | 'stageDelete'
  | 'stageRestore'
  | 'stageReorder'
  | 'stageBatchPaste'
  | 'markPending'
  | 'applyPartialCommit'
>;

export interface SealedGridEngine<TRow extends object> {
  readonly overlay: SealedStagingOverlay<TRow>;
  executeRead(): FrozenGridSnapshot<TRow>;
  enqueueWrite(intents: readonly MutationIntent<TRow>[]): Promise<SealedWriteResult<TRow>>;
  commit(): Promise<SealedWriteResult<TRow>>;
  subscribe(listener: () => void): () => void;
  notify(): void;
  dispose(): void;
}

export interface GridPipelineBuilder<
  TRow extends object,
  HasSource extends boolean = false,
  HasSanitizer extends boolean = false,
  HasValidator extends boolean = false,
  HasBatcher extends boolean = false,
> {
  readonly __typestate?: readonly [HasSource, HasSanitizer, HasValidator, HasBatcher];
  withSource(stage: SourceAdapter<TRow>): GridPipelineBuilder<TRow, true, HasSanitizer, HasValidator, HasBatcher>;
  withOverlayMerger(stage: OverlayMergerStage<TRow>): GridPipelineBuilder<TRow, HasSource, HasSanitizer, HasValidator, HasBatcher>;
  withQueryStage(stage: QueryStage<TRow>): GridPipelineBuilder<TRow, HasSource, HasSanitizer, HasValidator, HasBatcher>;
  withViewportStage(stage: ViewportStage<TRow>): GridPipelineBuilder<TRow, HasSource, HasSanitizer, HasValidator, HasBatcher>;
  withSanitizer(stage: SanitizerStage<TRow>): GridPipelineBuilder<TRow, HasSource, true, HasValidator, HasBatcher>;
  withValidator(
    this: GridPipelineBuilder<TRow, HasSource, true, HasValidator, HasBatcher>,
    stage: ValidatorStage<TRow>,
  ): GridPipelineBuilder<TRow, HasSource, true, true, HasBatcher>;
  withBatcher(
    this: GridPipelineBuilder<TRow, HasSource, HasSanitizer, true, HasBatcher>,
    stage: BatchStagingStage<TRow>,
  ): GridPipelineBuilder<TRow, HasSource, HasSanitizer, true, true>;
  withCommitTransport(stage: CommitTransportStage<TRow>): GridPipelineBuilder<TRow, HasSource, HasSanitizer, HasValidator, HasBatcher>;
  withTelemetry(stage: TelemetryAndA11yStage<TRow>): GridPipelineBuilder<TRow, HasSource, HasSanitizer, HasValidator, HasBatcher>;
  build(this: GridPipelineBuilder<TRow, true, true, true, true>): SealedGridEngine<TRow>;
}

export interface GridDIContainer<TRow extends object> extends Disposable {
  readonly engine: SealedGridEngine<TRow>;
  readonly overlay: SealedStagingOverlay<TRow>;
  dispose(): void;
}

export interface StagingOverlay<TRow extends object> {
  getDelta(rowId: RowId): StagedRowDelta<TRow> | undefined;
  getAllDeltas(): ReadonlyMap<RowId, StagedRowDelta<TRow>>;
  getError(rowId: RowId): RowError | undefined;
  getAllErrors(): ReadonlyMap<RowId, RowError>;
  getPendingIds(): ReadonlySet<RowId>;
  getSummary(): StagingSummary;
  canUndo(): boolean;
  canRedo(): boolean;
  stageCell(rowId: RowId, columnId: ColumnId, prevValue: unknown, nextValue: unknown): void;
  stageCreate(row: TRow, rank: string): void;
  stageDelete(rowId: RowId): void;
  stageRestore(rowId: RowId): void;
  stageReorder(rowId: RowId, prevRank: string, nextRank: string): void;
  stageBatchPaste(rows: readonly TRow[], ranks: readonly string[]): void;
  undo(): boolean;
  redo(): boolean;
  markPending(ids: readonly RowId[], pending: boolean): void;
  applyPartialCommit(report: BatchCommitReport): void;
  rebaseOverBase(confirmedRows: readonly TRow[]): readonly ConflictEntry[];
  mergeWithBase(confirmedRows: readonly TRow[], getRank: (row: TRow, index: number) => string): readonly GridRowView<TRow>[];
  discardAll(): void;
}

export type ClipboardFormat =
  | 'json'
  | 'ndjson'
  | 'google-sheets-html'
  | 'excel-html'
  | 'csv'
  | 'tsv'
  | 'single';

export interface ClipboardPayloadInput {
  readonly text?: string;
  readonly html?: string;
}

export interface ParsedClipboardResult {
  readonly format: ClipboardFormat;
  readonly delimiter: string | null;
  readonly matrix: readonly (readonly string[])[];
  readonly hasMergedCells: boolean;
  readonly hasExplicitHeaderGuess: boolean;
}

export interface ClipboardColumnMapping {
  readonly sourceIndex: number;
  readonly sourceHeader: string;
  readonly targetColumnId: ColumnId | null;
}

export interface ClipboardSanitizeIssue {
  readonly rowIndex: number;
  readonly columnId: ColumnId;
  readonly severity: 'error' | 'cwe-1236';
  readonly message: string;
}

export interface ValidatedClipboardImport<TRow extends object> {
  readonly rows: readonly TRow[];
  readonly mappings: readonly ClipboardColumnMapping[];
  readonly issues: readonly ClipboardSanitizeIssue[];
  readonly localeMode: LocaleNumberMode;
}

export type CoreAdapterInput<TRow extends object> = readonly TRow[] | Seq<TRow, ArrayShape>;
