import {
  createGridPipelineBuilder,
  createCoreSourceAdapter,
  type BatchStagingStage,
  type CellRenderContext,
  type RawMutationBatch,
  type SanitizedBatch,
  type SanitizerStage,
  type StagedBatch,
  type ValidatedBatch,
  type ValidatorStage,
} from '../src/index.ts';
import { ReadStageRank, WriteStageRank } from '../src/config.ts';

interface Row {
  readonly id: number;
  readonly name: string;
}

const source = createCoreSourceAdapter<Row>(() => [{ id: 1, name: 'A' }]);
const sanitizer: SanitizerStage<Row> = {
  __stageRank: WriteStageRank.Sanitizer,
  name: 's',
  execute: (b: RawMutationBatch<Row>) => b as unknown as SanitizedBatch<Row>,
};
const validator: ValidatorStage<Row> = {
  __stageRank: WriteStageRank.Validator,
  name: 'v',
  execute: (b: SanitizedBatch<Row>) => b as unknown as ValidatedBatch<Row>,
};
const batcher: BatchStagingStage<Row> = {
  __stageRank: WriteStageRank.BatchStaging,
  name: 'b',
  execute: () => ({ applied: 0, summary: { created: 0, updated: 0, deleted: 0 } }) as unknown as StagedBatch<Row>,
};

// Valid Typestate chain compiles cleanly
const engine = createGridPipelineBuilder<Row>()
  .withSource(source)
  .withSanitizer(sanitizer)
  .withValidator(validator)
  .withBatcher(batcher)
  .build();
void engine;

// @ts-expect-error Validator cannot be wired before Sanitizer
createGridPipelineBuilder<Row>().withSource(source).withValidator(validator);

// @ts-expect-error Batcher cannot be wired before Validator
createGridPipelineBuilder<Row>().withSource(source).withSanitizer(sanitizer).withBatcher(batcher);

// @ts-expect-error Cannot call build() before all mandatory stages are configured
createGridPipelineBuilder<Row>().withSource(source).withSanitizer(sanitizer).build();

// @ts-expect-error DeepReadonly CellRenderContext forbids mutating row fields
const checkCtx = (ctx: CellRenderContext<Row, string>) => { ctx.row.name = 'mutated'; };
void checkCtx;

// @ts-expect-error Sealed engine.overlay forbids direct stageCell mutations bypassing Sanitizer/Validator
engine.overlay.stageCell(1, 'name', 'A', 'B');
void ReadStageRank;
