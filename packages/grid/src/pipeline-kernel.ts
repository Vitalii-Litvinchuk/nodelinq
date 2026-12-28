/**
 * Deterministic Dual-Pipeline DI Kernel (Read R1->R5 & Write W1->W6), Typestate Builder,
 * DEV-runtime seal() stage validation, and write-trapping Proxy over CellRenderContext.
 */

import { $ } from '@nodelinq/core';
import { GRID_MESSAGES, ReadStageRank, WriteStageRank } from './config.ts';
import type {
  BatchCommitReport,
  BatchStagingStage,
  CellRenderContext,
  CommitTransportStage,
  CoreAdapterInput,
  FrozenGridSnapshot,
  GridDIContainer,
  GridPipelineBuilder,
  GridRowView,
  InputIngressStage,
  MergedCollection,
  MutationIntent,
  OverlayMergerStage,
  QueriedSequence,
  QueryStage,
  RawCollection,
  RawMutationBatch,
  ReadStageBase,
  SanitizedBatch,
  SanitizerStage,
  SealedGridEngine,
  SealedStagingOverlay,
  SealedWriteResult,
  SourceAdapter,
  StagedBatch,
  StagingOverlay,
  StagingSummary,
  TelemetryAndA11yStage,
  ValidatedBatch,
  ValidatorStage,
  ViewModelProjector,
  ViewportStage,
  WindowedSlice,
  WriteReceipt,
  WriteStageBase,
} from './contracts.ts';
import { createStagingOverlay } from './staging-overlay.ts';

/** Raised when dynamic DI arrays violate canonical stage ordering or mandatory contracts. */
export class PipelineInvariantError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PipelineInvariantError';
  }
}

/** Raised in dev mode if a render callback attempts to mutate CellRenderContext or row data. */
export class GridRenderMutationError extends TypeError {
  constructor(message: string) {
    super(message);
    this.name = 'GridRenderMutationError';
  }
}

function isDevRuntime(): boolean {
  if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'production') {
    return false;
  }
  return true;
}

/** Wrap CellRenderContext in a write-trapping Proxy in dev mode to catch cross-file aliasing mutations. */
export function createReadOnlyContextTrap<TRow extends object, TValue>(
  ctx: CellRenderContext<TRow, TValue>,
): CellRenderContext<TRow, TValue> {
  if (!isDevRuntime()) {
    return ctx;
  }
  const cache = new WeakMap<object, object>();
  const wrap = <O extends object>(target: O): O => {
    const existing = cache.get(target);
    if (existing !== undefined) {
      return existing as O;
    }
    const proxy = new Proxy(target, {
      get(t, prop, receiver) {
        const val = Reflect.get(t, prop, receiver);
        if (typeof val === 'object' && val !== null) {
          return wrap(val);
        }
        return val;
      },
      set(_t, prop) {
        throw new GridRenderMutationError(GRID_MESSAGES.renderContextMutation(String(prop)));
      },
      defineProperty(_t, prop) {
        throw new GridRenderMutationError(GRID_MESSAGES.renderContextMutation(String(prop)));
      },
      deleteProperty(_t, prop) {
        throw new GridRenderMutationError(GRID_MESSAGES.renderContextMutation(String(prop)));
      },
    });
    cache.set(target, proxy);
    return proxy;
  };
  return wrap(ctx);
}

const DEGENERATE_STAGES = new WeakSet<object>();

function isIdentityCallback(fn: Function): boolean {
  const fnSrc = fn.toString().replace(/\s+/g, '');
  if (/^(?:async)?\(?([A-Za-z_$][\w$]*)\)?=>(?:\{return\1;?\}|\1)$/.test(fnSrc)) {
    return true;
  }
  if (/^(?:async)?function(?:[A-Za-z_$][\w$]*)?\(([A-Za-z_$][\w$]*)\)\{return\1;?\}$/.test(fnSrc)) {
    return true;
  }
  return /^[A-Za-z_$][\w$]*\(([A-Za-z_$][\w$]*)\)\{return\1;?\}$/.test(fnSrc);
}

function looksDegenerateNoop(stage: WriteStageBase<unknown, unknown, number>): boolean {
  return DEGENERATE_STAGES.has(stage) || isIdentityCallback(stage.execute);
}

/** Validate runtime stage arrays (including spread plugins) during seal(). */
export function sealGridStages(
  readStages: readonly (ReadStageBase<unknown, unknown, number> | undefined)[],
  writeStages: readonly (WriteStageBase<unknown, unknown, number> | undefined)[],
): void {
  let prevRead = 0;
  for (let i = 0; i < readStages.length; i++) {
    const stage = readStages[i];
    if (stage === undefined) continue;
    if (stage.__stageRank <= prevRead) {
      throw new PipelineInvariantError(
        GRID_MESSAGES.invalidStageRankOrder('Read', prevRead, stage.__stageRank, stage.name),
      );
    }
    prevRead = stage.__stageRank;
  }

  let prevWrite = 0;
  let hasSanitizer = false;
  let hasValidator = false;
  let hasBatcher = false;

  for (let i = 0; i < writeStages.length; i++) {
    const stage = writeStages[i];
    if (stage === undefined) continue;
    if (stage.__stageRank <= prevWrite) {
      throw new PipelineInvariantError(
        GRID_MESSAGES.invalidStageRankOrder('Write', prevWrite, stage.__stageRank, stage.name),
      );
    }
    prevWrite = stage.__stageRank;
    if (stage.__stageRank === WriteStageRank.Sanitizer) {
      if (looksDegenerateNoop(stage)) {
        throw new PipelineInvariantError(GRID_MESSAGES.noopStageForbidden(stage.name));
      }
      hasSanitizer = true;
    } else if (stage.__stageRank === WriteStageRank.Validator) {
      if (looksDegenerateNoop(stage)) {
        throw new PipelineInvariantError(GRID_MESSAGES.noopStageForbidden(stage.name));
      }
      hasValidator = true;
    } else if (stage.__stageRank === WriteStageRank.BatchStaging) {
      if (looksDegenerateNoop(stage)) {
        throw new PipelineInvariantError(GRID_MESSAGES.noopStageForbidden(stage.name));
      }
      hasBatcher = true;
    }
  }

  if (!hasSanitizer) throw new PipelineInvariantError(GRID_MESSAGES.missingMandatoryStage('SanitizerStage'));
  if (!hasValidator) throw new PipelineInvariantError(GRID_MESSAGES.missingMandatoryStage('ValidatorStage'));
  if (!hasBatcher) throw new PipelineInvariantError(GRID_MESSAGES.missingMandatoryStage('BatchStagingStage'));
}

/** Default R1 SourceAdapter backed by @nodelinq/core fused sequences. */
export function createCoreSourceAdapter<TRow extends object>(
  readRows: () => CoreAdapterInput<TRow>,
): SourceAdapter<TRow> {
  return {
    __stageRank: ReadStageRank.Source,
    name: 'core-source',
    execute(): RawCollection<TRow> {
      const src = readRows();
      const arr = Array.isArray(src) ? src : $(src as Iterable<TRow>).toArray();
      return arr as unknown as RawCollection<TRow>;
    },
  };
}

/** Default R1 SourceAdapter backed by a @nodelinq/live LiveView or LiveCollection. */
export function createLiveSourceAdapter<TRow extends object>(
  readSnapshot: () => readonly TRow[],
): SourceAdapter<TRow> {
  return {
    __stageRank: ReadStageRank.Source,
    name: 'live-source',
    execute(): RawCollection<TRow> {
      return readSnapshot() as unknown as RawCollection<TRow>;
    },
  };
}

function stampBrand<T>(value: unknown): T {
  return value as T;
}

/** Create a typed R2 OverlayMergerStage without consumer-side brand casts. */
export function defineOverlayMergerStage<TRow extends object>(
  name: string,
  execute: (raw: readonly TRow[]) => readonly GridRowView<TRow>[],
): OverlayMergerStage<TRow> {
  return {
    __stageRank: ReadStageRank.OverlayMerger,
    name,
    execute: (raw) => stampBrand<MergedCollection<TRow>>(execute(raw)),
  };
}

/** Create a typed R3 QueryStage without consumer-side brand casts. */
export function defineQueryStage<TRow extends object>(
  name: string,
  execute: (merged: readonly GridRowView<TRow>[]) => readonly GridRowView<TRow>[],
): QueryStage<TRow> {
  return {
    __stageRank: ReadStageRank.Query,
    name,
    execute: (merged) => stampBrand<QueriedSequence<TRow>>(execute(merged)),
  };
}

/** Create a typed R4 ViewportStage without consumer-side brand casts. */
export function defineViewportStage<TRow extends object>(
  name: string,
  execute: (queried: readonly GridRowView<TRow>[]) => {
    readonly items: readonly GridRowView<TRow>[];
    readonly totalCount: number;
    readonly offset: number;
  },
): ViewportStage<TRow> {
  return {
    __stageRank: ReadStageRank.Viewport,
    name,
    execute: (queried) => stampBrand<WindowedSlice<TRow>>(execute(queried)),
  };
}

/** Create a typed W2 SanitizerStage without consumer-side brand casts. */
export function defineSanitizerStage<TRow extends object>(
  name: string,
  execute: (batch: readonly MutationIntent<TRow>[]) => readonly MutationIntent<TRow>[] | Promise<readonly MutationIntent<TRow>[]>,
): SanitizerStage<TRow> {
  const stage: SanitizerStage<TRow> = {
    __stageRank: WriteStageRank.Sanitizer,
    name,
    execute: async (batch) => stampBrand<SanitizedBatch<TRow>>(await execute(batch)),
  };
  if (isIdentityCallback(execute)) {
    DEGENERATE_STAGES.add(stage);
  }
  return stage;
}

/** Create a typed W3 ValidatorStage without consumer-side brand casts. */
export function defineValidatorStage<TRow extends object>(
  name: string,
  execute: (batch: readonly MutationIntent<TRow>[]) => readonly MutationIntent<TRow>[] | Promise<readonly MutationIntent<TRow>[]>,
): ValidatorStage<TRow> {
  const stage: ValidatorStage<TRow> = {
    __stageRank: WriteStageRank.Validator,
    name,
    execute: async (batch) => stampBrand<ValidatedBatch<TRow>>(await execute(batch)),
  };
  if (isIdentityCallback(execute)) {
    DEGENERATE_STAGES.add(stage);
  }
  return stage;
}

/** Create a typed W4 BatchStagingStage without consumer-side brand casts. */
export function defineBatchStagingStage<TRow extends object>(
  name: string,
  execute: (batch: readonly MutationIntent<TRow>[]) => { readonly applied: number; readonly summary: StagingSummary } | Promise<{ readonly applied: number; readonly summary: StagingSummary }>,
): BatchStagingStage<TRow> {
  const stage: BatchStagingStage<TRow> = {
    __stageRank: WriteStageRank.BatchStaging,
    name,
    execute: async (batch) => stampBrand<StagedBatch<TRow>>(await execute(batch)),
  };
  if (isIdentityCallback(execute)) {
    DEGENERATE_STAGES.add(stage);
  }
  return stage;
}

/** Create a typed W5 CommitTransportStage without consumer-side brand casts. */
export function defineCommitTransportStage<TRow extends object>(
  name: string,
  execute: (staged: { readonly applied: number; readonly summary: StagingSummary }) => {
    readonly committed: boolean;
    readonly report?: BatchCommitReport;
    readonly rows?: readonly TRow[];
  } | Promise<{
    readonly committed: boolean;
    readonly report?: BatchCommitReport;
    readonly rows?: readonly TRow[];
  }>,
): CommitTransportStage<TRow> {
  return {
    __stageRank: WriteStageRank.CommitTransport,
    name,
    execute: async (staged) => stampBrand<WriteReceipt<TRow>>(await execute(staged)),
  };
}

/** Create a typed W6 TelemetryAndA11yStage without consumer-side brand casts. */
export function defineTelemetryStage<TRow extends object>(
  name: string,
  execute: (receipt: { readonly committed: boolean; readonly report?: BatchCommitReport; readonly rows?: readonly TRow[] }) => {
    readonly ok: boolean;
    readonly receipt: WriteReceipt<TRow>;
    readonly announcement: string;
  },
): TelemetryAndA11yStage<TRow> {
  return {
    __stageRank: WriteStageRank.Telemetry,
    name,
    execute: (receipt) => stampBrand<SealedWriteResult<TRow>>(execute(receipt)),
  };
}

/** Build a typestate-enforced, sealed Dual-Pipeline DI Grid Engine. */
export function createGridPipelineBuilder<TRow extends object>(
  customOverlay?: StagingOverlay<TRow>,
): GridPipelineBuilder<TRow, false, false, false, false> {
  const overlay = customOverlay ?? createStagingOverlay<TRow>();

  let r1: SourceAdapter<TRow> | undefined;
  let r2: OverlayMergerStage<TRow> = {
    __stageRank: ReadStageRank.OverlayMerger,
    name: 'default-overlay-merger',
    execute(raw: RawCollection<TRow>): MergedCollection<TRow> {
      return overlay.mergeWithBase(raw, (row, idx) => {
        const rank = (row as { readonly rank?: unknown }).rank;
        return typeof rank === 'string' ? rank : String(idx).padStart(6, '0');
      }) as unknown as MergedCollection<TRow>;
    },
  };
  let r3: QueryStage<TRow> = {
    __stageRank: ReadStageRank.Query,
    name: 'default-query-stage',
    execute: (merged) => merged as unknown as QueriedSequence<TRow>,
  };
  let r4: ViewportStage<TRow> = {
    __stageRank: ReadStageRank.Viewport,
    name: 'default-viewport-stage',
    execute: (queried) =>
      ({
        items: queried,
        totalCount: queried.length,
        offset: 0,
      }) as unknown as WindowedSlice<TRow>,
  };
  const r5: ViewModelProjector<TRow> = {
    __stageRank: ReadStageRank.Projector,
    name: 'sealed-view-projector',
    execute: (slice) =>
      Object.freeze({
        rows: slice.items,
        totalCount: slice.totalCount,
        offset: slice.offset,
        dirtySummary: Object.freeze(overlay.getSummary()),
      }) as unknown as FrozenGridSnapshot<TRow>,
  };

  const w1: InputIngressStage<TRow> = {
    __stageRank: WriteStageRank.InputIngress,
    name: 'default-input-ingress',
    execute: (intents) => intents as unknown as RawMutationBatch<TRow>,
  };
  let w2: SanitizerStage<TRow> | undefined;
  let w3: ValidatorStage<TRow> | undefined;
  let w4: BatchStagingStage<TRow> | undefined;
  let w5: CommitTransportStage<TRow> = {
    __stageRank: WriteStageRank.CommitTransport,
    name: 'default-noop-commit-transport',
    execute: () => ({ committed: true }) as unknown as WriteReceipt<TRow>,
  };
  let w6: TelemetryAndA11yStage<TRow> = {
    __stageRank: WriteStageRank.Telemetry,
    name: 'default-telemetry-a11y',
    execute: (receipt) =>
      ({
        ok: true,
        receipt,
        announcement: receipt.committed ? 'Changes committed.' : 'Staged locally.',
      }) as unknown as SealedWriteResult<TRow>,
  };

  const builder: Record<string, unknown> = {
    withSource(stage: SourceAdapter<TRow>) { r1 = stage; return builder; },
    withOverlayMerger(stage: OverlayMergerStage<TRow>) { r2 = stage; return builder; },
    withQueryStage(stage: QueryStage<TRow>) { r3 = stage; return builder; },
    withViewportStage(stage: ViewportStage<TRow>) { r4 = stage; return builder; },
    withSanitizer(stage: SanitizerStage<TRow>) { w2 = stage; return builder; },
    withValidator(stage: ValidatorStage<TRow>) { w3 = stage; return builder; },
    withBatcher(stage: BatchStagingStage<TRow>) { w4 = stage; return builder; },
    withCommitTransport(stage: CommitTransportStage<TRow>) { w5 = stage; return builder; },
    withTelemetry(stage: TelemetryAndA11yStage<TRow>) { w6 = stage; return builder; },
    build(): SealedGridEngine<TRow> {
      sealGridStages(
        [r1, r2, r3, r4, r5] as unknown as ReadStageBase<unknown, unknown, number>[],
        [w1, w2, w3, w4, w5, w6] as unknown as WriteStageBase<unknown, unknown, number>[],
      );
      if (r1 === undefined || w2 === undefined || w3 === undefined || w4 === undefined) {
        throw new PipelineInvariantError(GRID_MESSAGES.missingMandatoryStage('CoreRead/WriteStages'));
      }
      const sourceStage = r1;
      const sanitizerStage = w2;
      const validatorStage = w3;
      const batcherStage = w4;
      const listeners = new Set<() => void>();
      let disposed = false;

      const notify = () => {
        for (const fn of listeners) fn();
      };
      const sealedOverlay = createSealedOverlayView(overlay);

      return {
        overlay: sealedOverlay,
        executeRead(): FrozenGridSnapshot<TRow> {
          if (disposed) throw new PipelineInvariantError(GRID_MESSAGES.disposedContainer);
          const raw = sourceStage.execute();
          const merged = r2.execute(raw);
          const queried = r3.execute(merged);
          const windowed = r4.execute(queried);
          return r5.execute(windowed);
        },
        async enqueueWrite(intents: readonly MutationIntent<TRow>[]): Promise<SealedWriteResult<TRow>> {
          if (disposed) throw new PipelineInvariantError(GRID_MESSAGES.disposedContainer);
          const rawBatch = await w1.execute(intents);
          const sanitized = await sanitizerStage.execute(rawBatch);
          const validated = await validatorStage.execute(sanitized);
          const staged = await batcherStage.execute(validated);
          const result = await w6.execute({ committed: false, summary: staged.summary } as unknown as WriteReceipt<TRow>);
          notify();
          return result;
        },
        async commit(): Promise<SealedWriteResult<TRow>> {
          if (disposed) throw new PipelineInvariantError(GRID_MESSAGES.disposedContainer);
          const staged = {
            applied: 0,
            summary: overlay.getSummary(),
          } as unknown as StagedBatch<TRow>;
          const receipt = await w5.execute(staged);
          const sealed = await w6.execute(receipt);
          notify();
          return sealed;
        },
        subscribe(listener: () => void): () => void {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
        notify,
        dispose(): void {
          disposed = true;
          listeners.clear();
        },
      };
    },
  };

  return builder as unknown as GridPipelineBuilder<TRow, false, false, false, false>;
}

/** Create a scoped DI container implementing ES2026 Disposable (`Symbol.dispose`). */
export function createGridContainer<TRow extends object>(
  engine: SealedGridEngine<TRow>,
): GridDIContainer<TRow> {
  return {
    engine,
    overlay: engine.overlay,
    dispose(): void {
      engine.dispose();
    },
    [Symbol.dispose](): void {
      engine.dispose();
    },
  };
}

function createSealedOverlayView<TRow extends object>(
  overlay: StagingOverlay<TRow>,
): SealedStagingOverlay<TRow> {
  return Object.freeze({
    getDelta: (rowId) => overlay.getDelta(rowId),
    getAllDeltas: () => overlay.getAllDeltas(),
    getError: (rowId) => overlay.getError(rowId),
    getAllErrors: () => overlay.getAllErrors(),
    getPendingIds: () => overlay.getPendingIds(),
    getSummary: () => overlay.getSummary(),
    canUndo: () => overlay.canUndo(),
    canRedo: () => overlay.canRedo(),
    undo: () => overlay.undo(),
    redo: () => overlay.redo(),
    rebaseOverBase: (confirmedRows) => overlay.rebaseOverBase(confirmedRows),
    mergeWithBase: (confirmedRows, getRank) => overlay.mergeWithBase(confirmedRows, getRank),
    discardAll: () => overlay.discardAll(),
  });
}
