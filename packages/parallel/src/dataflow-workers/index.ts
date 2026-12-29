/**
 * Autonomous tree-shakeable entry point for @nodelinq/parallel/dataflow-workers.
 */

export type {
  WorkerActionBlockOptions,
  WorkerDataflowConsumeResult,
  WorkerDataflowLink,
  WorkerDataflowLinkOptions,
  WorkerDataflowSource,
  WorkerDataflowTarget,
  WorkerModuleProcessor,
  WorkerPropagatorBlock,
  WorkerTransformBlockOptions,
} from './contracts.ts';
export { createWorkerActionBlock, createWorkerTransformBlock } from './worker-blocks.ts';
