/**
 * Multi-core scoring adapter combining:
 * - @nodelinq/parallel (.asParallel() via ./register, SharedArrayBuffer compaction, static ESM modules)
 * - @nodelinq/parallel/dataflow-workers (createWorkerTransformBlock / createWorkerActionBlock)
 */

import '@nodelinq/parallel/register';
import { $ } from '@nodelinq/core';
import {
  createWorkerActionBlock,
  createWorkerTransformBlock,
  type WorkerPropagatorBlock,
} from '@nodelinq/parallel/dataflow-workers';
import { CLEARFLOW_DEFAULTS } from '../../shared/config.ts';
import type { ScoringTaskInput, ScoringTaskOutput } from '../domain/risk-kernel.worker-ops.ts';

const WORKER_OPS_URL = new URL('../domain/risk-kernel.worker-ops.ts', import.meta.url);

export interface ParallelScoringSummary {
  readonly highAmounts: Float64Array;
  readonly riskVector: Float64Array;
  readonly totalRiskSum: number;
}

/** Run CSP-safe parallel compaction + weighted risk vector calculation on Float64Array (zero eval). */
export async function scoreAmountsParallel(
  amountsUsd: Float64Array,
  minUsd = 250,
): Promise<ParallelScoringSummary> {
  const highAmounts = await $(amountsUsd)
    .asParallel({
      minElementsThreshold: CLEARFLOW_DEFAULTS.workerParallelThreshold,
      degreeOfParallelism: CLEARFLOW_DEFAULTS.workerBatchParallelism,
      env: { minUsd },
    })
    .whereModule(WORKER_OPS_URL, 'isHighAmount')
    .$;

  const riskVector = await $(highAmounts)
    .asParallel({
      minElementsThreshold: CLEARFLOW_DEFAULTS.workerParallelThreshold,
      degreeOfParallelism: CLEARFLOW_DEFAULTS.workerBatchParallelism,
      env: { weight: 0.82, bias: 0.08 },
    })
    .selectModule<number>(WORKER_OPS_URL, 'computeWeightedRisk')
    .$;

  const totalRiskSum = await $(riskVector)
    .asParallel({
      minElementsThreshold: CLEARFLOW_DEFAULTS.workerParallelThreshold,
      degreeOfParallelism: CLEARFLOW_DEFAULTS.workerBatchParallelism,
    })
    .aggregateModule<number>(
      WORKER_OPS_URL,
      'riskSeed',
      'riskAccumulate',
      (left, right) => left + right,
    );

  return { highAmounts, riskVector, totalRiskSum };
}

/** Construct static ESM worker_threads Dataflow blocks linking seamlessly with @nodelinq/async/dataflow. */
export function createClearingWorkerBlocks(signal?: AbortSignal): {
  readonly scoreBlock: WorkerPropagatorBlock<ScoringTaskInput, ScoringTaskOutput>;
  readonly checksumAction: ReturnType<typeof createWorkerActionBlock<ScoringTaskOutput>>;
} {
  const scoreBlock = createWorkerTransformBlock<ScoringTaskInput, ScoringTaskOutput>({
    processor: { moduleUrl: WORKER_OPS_URL, exportName: 'scoreOrderInWorker' },
    maxDegreeOfParallelism: CLEARFLOW_DEFAULTS.workerBatchParallelism,
    ensureOrdered: false,
    ...(signal ? { cancellationSignal: signal } : {}),
  });

  const checksumAction = createWorkerActionBlock<ScoringTaskOutput>({
    processor: { moduleUrl: WORKER_OPS_URL, exportName: 'auditBinaryChecksum' },
    maxDegreeOfParallelism: 1,
    ...(signal ? { cancellationSignal: signal } : {}),
  });

  return { scoreBlock, checksumAction };
}
