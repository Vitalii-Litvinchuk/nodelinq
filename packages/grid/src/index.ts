/**
 * Public entry point for @nodelinq/grid (zero global prototype mutations, framework-agnostic).
 */

export type * from './contracts.ts';
export {
  BASE62_DIGITS,
  DANGEROUS_FORMULA_PREFIXES,
  GRID_DEFAULTS,
  GRID_MESSAGES,
  ReadStageRank,
  WriteStageRank,
} from './config.ts';
export {
  compareRankedRows,
  generateKeyBetween,
  generateNKeysBetween,
  needsRebalance,
} from './fractional-index.ts';
export { createStagingOverlay } from './staging-overlay.ts';
export {
  createCoreSourceAdapter,
  createGridContainer,
  createGridPipelineBuilder,
  createLiveSourceAdapter,
  createReadOnlyContextTrap,
  defineBatchStagingStage,
  defineCommitTransportStage,
  defineOverlayMergerStage,
  defineQueryStage,
  defineSanitizerStage,
  defineTelemetryStage,
  defineValidatorStage,
  defineViewportStage,
  GridRenderMutationError,
  PipelineInvariantError,
  sealGridStages,
} from './pipeline-kernel.ts';
export {
  detectFormulaInjection,
  detectHeaderAndMapColumns,
  inferColumnNumberLocale,
  neutralizeFormulaCell,
  parseLocaleNumber,
  prepareClipboardRows,
  validateClipboardRows,
} from './clipboard-sanitizer.ts';
export {
  detectDelimiter,
  parseClipboardPayload,
  parseDelimitedMatrix,
  parseHtmlTable,
  type HtmlParserLike,
} from './clipboard-parser.ts';
