/**
 * Static configuration, stage ranks, CWE-1236 formula prefixes, and diagnostics for @nodelinq/grid.
 */

export const BASE62_DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

export const ReadStageRank = Object.freeze({
  Source: 10 as const,
  OverlayMerger: 20 as const,
  Query: 30 as const,
  Viewport: 40 as const,
  Projector: 50 as const,
});

export const WriteStageRank = Object.freeze({
  InputIngress: 10 as const,
  Sanitizer: 20 as const,
  Validator: 30 as const,
  BatchStaging: 40 as const,
  CommitTransport: 50 as const,
  Telemetry: 60 as const,
});

export const GRID_DEFAULTS = Object.freeze({
  maxUndoDepth: 200,
  fractionalRebalanceThreshold: 64,
  clipboardHeaderSampleRows: 20,
});

export const DANGEROUS_FORMULA_PREFIXES: ReadonlySet<string> = new Set([
  '=',
  '+',
  '-',
  '@',
  '\t',
  '\r',
  '\n',
  '\0',
  '＝',
  '＋',
  '－',
  '＠',
]);

export const GRID_MESSAGES = Object.freeze({
  invalidFractionalBounds: (a: string | null, b: string | null): string =>
    `Lower fractional bound "${String(a)}" must be strictly less than upper bound "${String(b)}".`,
  invalidBatchCount: 'Fractional key batch count must be a non-negative safe integer.',
  missingMandatoryStage: (stageName: string): string =>
    `Grid pipeline invariant violated: mandatory stage "${stageName}" is missing.`,
  invalidStageRankOrder: (direction: 'Read' | 'Write', expectedMin: number, actual: number, name: string): string =>
    `${direction} pipeline invariant violated: stage "${name}" rank ${String(actual)} broke monotonic order (expected > ${String(expectedMin)}).`,
  noopStageForbidden: (name: string): string =>
    `Grid pipeline invariant violated: mandatory stage "${name}" cannot be replaced with a degenerate no-op function.`,
  renderContextMutation: (prop: string): string =>
    `Display-only CellRenderContext is read-only in dev mode; attempted mutation of "${prop}". Emit data-grid-action instead.`,
  cwe1236Warning: (prefix: string): string =>
    `Potential formula injection prefix "${prefix}" (OWASP CWE-1236). Will be neutralized on spreadsheet export.`,
  invalidNumberValue: (raw: string): string => `Value "${raw}" is not a valid finite number.`,
  invalidBooleanValue: (raw: string): string => `Value "${raw}" is not a valid boolean.`,
  disposedContainer: 'GridDIContainer has already been disposed.',
});
