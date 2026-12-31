/**
 * Main ClearFlow clearing mesh uniting:
 * - @nodelinq/async/channels (Bounded wait / dropOldest, Unbounded)
 * - @nodelinq/async/channels/prioritized (VIP / flagged fast lane)
 * - @nodelinq/async/timers (PeriodicTimer flush + SLA check)
 * - @nodelinq/async/dataflow (Buffer, Transform, TransformMany, JoinBlock 2PC,
 *   BatchedJoinBlock, Broadcast, WriteOnce, Batch, Action, nullTarget)
 * - @nodelinq/parallel/dataflow-workers (WorkerTransformBlock / WorkerActionBlock)
 */

import {
  createBoundedChannel,
  createUnboundedChannel,
  type ChannelReader,
} from '@nodelinq/async/channels';
import { createUnboundedPrioritizedChannel } from '@nodelinq/async/channels/prioritized';
import {
  createActionBlock,
  createBatchBlock,
  createBatchedJoinBlock,
  createBroadcastBlock,
  createBufferBlock,
  createJoinBlock,
  createTransformBlock,
  createTransformManyBlock,
  createWriteOnceBlock,
  nullTarget,
  sendAsync,
  type ITargetBlock,
} from '@nodelinq/async/dataflow';
import { createPeriodicTimer } from '@nodelinq/async/timers';
import { $ } from '@nodelinq/core';
import { getSystemTimeProvider, type TimeProviderLike } from '@nodelinq/core/time';
import { generateKeyBetween } from '@nodelinq/grid/fractional';
import {
  CLEARFLOW_DEFAULTS,
  EnqueueStatus,
  WorkerExecutionMode,
  type EnqueueStatusKind,
  type WorkerExecutionModeKind,
} from '../../shared/config.ts';
import type { ClearedOrderRecord, NormalizedOrder, PartnerAuthResult } from '../../shared/contracts.ts';
import { buildBatchDigestBuffer } from '../domain/order-normalizer.ts';
import {
  scoreOrderInWorker,
  type ScoringTaskInput,
  type ScoringTaskOutput,
} from '../domain/risk-kernel.worker-ops.ts';
import type { SlaScheduler } from '../domain/sla-scheduler.ts';
import type { TelemetryWindow } from '../domain/telemetry-window.ts';
import type { PartnerClient } from '../adapters/partner-client.ts';
import { createClearingWorkerBlocks } from '../adapters/scoring-worker.ts';

export interface ClearingMeshOptions {
  readonly partnerClient: PartnerClient;
  readonly slaScheduler: SlaScheduler;
  readonly telemetryWindow: TelemetryWindow;
  readonly onPersistBatch: (records: readonly ClearedOrderRecord[]) => Promise<void> | void;
  readonly onSettledOrder?: (record: ClearedOrderRecord) => void;
  readonly timeProvider?: TimeProviderLike;
  readonly batchFlushSize?: number;
  readonly batchFlushIntervalMs?: number;
  readonly workerMode?: WorkerExecutionModeKind;
}

export interface ClearingMesh {
  readonly triageReader: ChannelReader<ClearedOrderRecord>;
  readonly telemetryReader: ChannelReader<{ readonly latencyMs: number; readonly status: string }>;
  readonly fxSnapshotBlock: ReturnType<typeof createWriteOnceBlock<{ readonly shiftStartedAtMs: number; readonly baseUsd: number }>>;
  ingest(order: NormalizedOrder): EnqueueStatusKind;
  submitSettlement(record: ClearedOrderRecord): void;
  flushNow(): void;
  getCounters(): {
    readonly ingested: number;
    readonly settled: number;
    readonly review: number;
    readonly overdueSla: number;
    readonly auditBatches: number;
  };
  drainAndDispose(): Promise<void>;
}

/** Assemble the end-to-end sequential ClearFlow pipeline mesh. */
export function createClearingMesh(options: ClearingMeshOptions): ClearingMesh {
  const clock = options.timeProvider ?? getSystemTimeProvider();
  const flushSize = options.batchFlushSize ?? CLEARFLOW_DEFAULTS.batchFlushSize;
  const flushMs = options.batchFlushIntervalMs ?? CLEARFLOW_DEFAULTS.batchFlushIntervalMs;
  const useWorkers = (options.workerMode ?? WorkerExecutionMode.WorkerThreads) === WorkerExecutionMode.WorkerThreads;

  const loopAbort = new AbortController();
  const loopSignal = loopAbort.signal;

  const normalChannel = createBoundedChannel<NormalizedOrder>({
    capacity: CLEARFLOW_DEFAULTS.orderChannelCapacity,
    fullMode: 'wait',
  });
  const priorityChannel = createUnboundedPrioritizedChannel<NormalizedOrder>({
    comparator: (a, b) => a.priorityRank - b.priorityRank || a.createdAtMs - b.createdAtMs,
  });
  const triageChannel = createUnboundedChannel<ClearedOrderRecord>();
  const telemetryChannel = createBoundedChannel<{ readonly latencyMs: number; readonly status: string }>({
    capacity: CLEARFLOW_DEFAULTS.telemetryChannelCapacity,
    fullMode: 'dropOldest',
  });

  const fxSnapshotBlock = createWriteOnceBlock<{ readonly shiftStartedAtMs: number; readonly baseUsd: number }>();
  void sendAsync(fxSnapshotBlock, { shiftStartedAtMs: clock.getUtcNow(), baseUsd: 1.0 });

  const pendingByOrderId = new Map<string, NormalizedOrder>();
  let lastRank = 'a0';
  let ingested = 0;
  let settled = 0;
  let review = 0;
  let overdueSla = 0;
  let auditBatches = 0;
  let inFlight = 0;
  let idleWaiters: Array<() => void> = [];

  const notifyIdle = (): void => {
    if (inFlight === 0 && pendingByOrderId.size === 0) {
      const list = idleWaiters;
      idleWaiters = [];
      for (const resolve of list) resolve();
    }
  };

  // --- Dataflow Mesh (graceful completion shutdown, zero lossy Broadcast overwrite) ---
  const ingressBuffer = createBufferBlock<NormalizedOrder>();
  const latestOrderBroadcast = createBroadcastBlock<NormalizedOrder>((order) => order);
  const orderIdentityBranch = createTransformBlock<NormalizedOrder, NormalizedOrder>(
    (order) => order,
    { maxDegreeOfParallelism: 1, ensureOrdered: true },
  );
  const partnerAuthBranch = createTransformBlock<NormalizedOrder, PartnerAuthResult>(
    async (order) => options.partnerClient.authorize(order, loopSignal),
    { maxDegreeOfParallelism: 8, ensureOrdered: true },
  );

  // Lossless fan-out dispatcher so bursts never overwrite inside single-slot BroadcastBlock
  const ingressDispatcher = createActionBlock<NormalizedOrder>(
    async (order) => {
      await Promise.all([
        sendAsync(orderIdentityBranch, order),
        sendAsync(lineItemExpander, order),
        sendAsync(partnerAuthBranch, order),
        sendAsync(latestOrderBroadcast, order),
      ]);
    },
    { maxDegreeOfParallelism: 1 },
  );
  latestOrderBroadcast.linkTo(nullTarget(), { propagateCompletion: false });

  // Split line-items for batch audit telemetry via TransformManyBlock
  const lineItemExpander = createTransformManyBlock<NormalizedOrder, { readonly sku: string; readonly cents: number }>(
    (order) => $(order.items).select((it) => ({ sku: it.sku, cents: it.unitPriceCents * it.qty })).$,
  );
  const lineItemSink = createActionBlock<{ readonly sku: string; readonly cents: number }>(() => undefined);
  lineItemExpander.linkTo(lineItemSink, { propagateCompletion: true }, (it) => it.cents > 0);
  lineItemExpander.linkTo(nullTarget(), { propagateCompletion: false });

  // 2PC non-greedy JoinBlock pairing each order with its Partner Gateway authorization
  const joinOrderAndAuth = createJoinBlock<NormalizedOrder, PartnerAuthResult>({
    greedy: false,
  });

  const pairToScoringInput = createTransformBlock<readonly [NormalizedOrder, PartnerAuthResult], ScoringTaskInput>(
    ([order, auth]) => ({ order, auth }),
  );

  const workerBlocks = useWorkers ? createClearingWorkerBlocks() : null;
  const scoringNode: ITargetBlock<ScoringTaskInput> & {
    linkTo: (target: ITargetBlock<ScoringTaskOutput>, opts?: { propagateCompletion?: boolean }, pred?: (v: ScoringTaskOutput) => boolean) => void;
    complete: () => void;
  } = workerBlocks
    ? (workerBlocks.scoreBlock as unknown as ITargetBlock<ScoringTaskInput> & {
        linkTo: (target: ITargetBlock<ScoringTaskOutput>, opts?: { propagateCompletion?: boolean }, pred?: (v: ScoringTaskOutput) => boolean) => void;
        complete: () => void;
      })
    : createTransformBlock<ScoringTaskInput, ScoringTaskOutput>(
        (input) => scoreOrderInWorker(input),
        { maxDegreeOfParallelism: 4, ensureOrdered: false },
      );

  const recordAssembler = createTransformBlock<ScoringTaskOutput, ClearedOrderRecord>(
    (scored) => {
      const order = pendingByOrderId.get(scored.orderId);
      pendingByOrderId.delete(scored.orderId);
      if (workerBlocks) {
        void sendAsync(workerBlocks.checksumAction as unknown as ITargetBlock<ScoringTaskOutput>, scored);
      }
      const nextRank = generateKeyBetween(lastRank, null);
      lastRank = nextRank;
      const nowMs = clock.getUtcNow();
      const record: ClearedOrderRecord = {
        id: scored.orderId,
        merchantId: order?.merchantId ?? 'unknown',
        customerName: order?.customerName ?? 'unknown',
        country: order?.country ?? 'US',
        currency: order?.currency ?? 'USD',
        amountCents: order?.amountCents ?? 0,
        usdCents: order?.usdCents ?? 0,
        feeCents: order?.feeCents ?? 0,
        riskScore: scored.riskScore,
        marginScore: scored.marginScore,
        status: scored.status,
        decision: scored.decision,
        rank: nextRank,
        note: order?.note ?? '',
        scanFlags: order?.scanFlags ?? [],
        authCode: scored.authCode,
        executionSource: scored.executionSource,
        version: 1,
        updatedAtMs: nowMs,
        createdAtMs: order?.createdAtMs ?? nowMs,
      };

      const latencyMs = Math.max(0, nowMs - record.createdAtMs);
      options.telemetryWindow.record(latencyMs);
      telemetryChannel.writer.tryWrite({ latencyMs, status: record.status });
      inFlight = Math.max(0, inFlight - 1);
      notifyIdle();
      return record;
    },
  );

  // Fan-out scored records losslessly to DB Batcher, Triage Queue, Settlement, and Broadcast snapshot
  const latestScoredBroadcast = createBroadcastBlock<ClearedOrderRecord>((r) => r);
  latestScoredBroadcast.linkTo(nullTarget(), { propagateCompletion: false });
  const dbBatchBlock = createBatchBlock<ClearedOrderRecord>(flushSize);
  const dbWriteAction = createActionBlock<ClearedOrderRecord[]>(
    async (batch) => {
      if (batch.length === 0) return;
      await options.onPersistBatch(batch);
    },
  );

  const triageForwardAction = createActionBlock<ClearedOrderRecord>(
    (record) => {
      review++;
      triageChannel.writer.tryWrite(record);
    },
  );

  const settlementAction = createActionBlock<ClearedOrderRecord>(
    (record) => {
      settled++;
      options.onSettledOrder?.(record);
    },
  );

  const fanOutDispatcher = createActionBlock<ClearedOrderRecord>(
    async (record) => {
      await Promise.all([
        sendAsync(dbBatchBlock, record),
        sendAsync(latestScoredBroadcast, record),
        record.status === 'review' || record.status === 'flagged' || record.status === 'blocked'
          ? sendAsync(triageForwardAction, record)
          : sendAsync(settlementAction, record),
      ]);
    },
    { maxDegreeOfParallelism: 1 },
  );

  // BatchedJoinBlock pairs settlement audit records with digest metadata
  const auditJoin = createBatchedJoinBlock<ClearedOrderRecord, number>(Math.max(2, Math.min(10, flushSize)));
  const auditAction = createActionBlock<readonly [ClearedOrderRecord[], number[]]>(
    () => {
      auditBatches++;
    },
  );
  auditJoin.linkTo(auditAction, { propagateCompletion: true });

  // Wire the DAG (lossless dispatchers + 2PC JoinBlock; filtered links end with nullTarget)
  ingressBuffer.linkTo(ingressDispatcher, { propagateCompletion: true });
  orderIdentityBranch.linkTo(joinOrderAndAuth.target1, { propagateCompletion: true });
  partnerAuthBranch.linkTo(joinOrderAndAuth.target2, { propagateCompletion: true });
  joinOrderAndAuth.linkTo(pairToScoringInput, { propagateCompletion: true });
  pairToScoringInput.linkTo(scoringNode, { propagateCompletion: true });
  scoringNode.linkTo(recordAssembler, { propagateCompletion: true });
  recordAssembler.linkTo(fanOutDispatcher, { propagateCompletion: true });
  dbBatchBlock.linkTo(dbWriteAction, { propagateCompletion: true });

  // Pump priority lane ahead of normal lane
  const pumpLoop = (async (): Promise<void> => {
    const drainPriorityFirst = async (): Promise<'moved' | 'empty'> => {
      const pItem = priorityChannel.reader.tryRead();
      if (pItem.ok) {
        await sendAsync(ingressBuffer, pItem.value);
        return 'moved';
      }
      const nItem = normalChannel.reader.tryRead();
      if (nItem.ok) {
        await sendAsync(ingressBuffer, nItem.value);
        return 'moved';
      }
      return 'empty';
    };

    while (!loopSignal.aborted) {
      const step = await drainPriorityFirst();
      if (step === 'moved') continue;
      const waitP = priorityChannel.reader.waitToReadAsync(loopSignal).catch(() => false);
      const waitN = normalChannel.reader.waitToReadAsync(loopSignal).catch(() => false);
      const ready = await Promise.race([waitP, waitN]);
      if (!ready && priorityChannel.reader.count === 0 && normalChannel.reader.count === 0) {
        break;
      }
    }
  })();

  // PeriodicTimer drives batch flushing and SLA checks without busy loops
  const flushTimer = createPeriodicTimer(flushMs, { timeProvider: clock, unref: true });
  const flushLoop = (async (): Promise<void> => {
    while (await flushTimer.waitForNextTickAsync(loopSignal)) {
      dbBatchBlock.triggerBatch();
      const overdue = options.slaScheduler.drainOverdue(clock.getUtcNow());
      if (overdue.length > 0) {
        overdueSla += overdue.length;
      }
    }
  })();

  return {
    triageReader: triageChannel.reader,
    telemetryReader: telemetryChannel.reader,
    fxSnapshotBlock,
    ingest(order: NormalizedOrder): EnqueueStatusKind {
      pendingByOrderId.set(order.id, order);
      options.slaScheduler.schedule({
        orderId: order.id,
        merchantId: order.merchantId,
        dueAtMs: order.slaDueAtMs,
      });
      const digest = buildBatchDigestBuffer([order]);
      void sendAsync(auditJoin.target2, digest.summaryBytes[0] ?? 0);
      ingested++;
      inFlight++;

      const accepted =
        order.priorityRank === 0
          ? priorityChannel.writer.tryWrite(order)
          : normalChannel.writer.tryWrite(order);
      return accepted ? EnqueueStatus.Accepted : EnqueueStatus.Rejected;
    },
    submitSettlement(record: ClearedOrderRecord): void {
      settled++;
      void sendAsync(auditJoin.target1, record);
      options.onSettledOrder?.(record);
    },
    flushNow(): void {
      dbBatchBlock.triggerBatch();
    },
    getCounters() {
      return { ingested, settled, review, overdueSla, auditBatches };
    },
    async drainAndDispose(): Promise<void> {
      // Wait for all currently accepted items to finish scoring
      if (inFlight > 0 || pendingByOrderId.size > 0) {
        await new Promise<void>((resolve) => {
          idleWaiters.push(resolve);
        });
      }
      dbBatchBlock.triggerBatch();
      priorityChannel.writer.tryComplete();
      normalChannel.writer.tryComplete();
      flushTimer.dispose();
      loopAbort.abort();
      await Promise.allSettled([pumpLoop, flushLoop]);
      ingressBuffer.complete();
      await Promise.allSettled([ingressDispatcher.completion]);
      orderIdentityBranch.complete();
      lineItemExpander.complete();
      partnerAuthBranch.complete();
      await Promise.allSettled([fanOutDispatcher.completion]);
      dbBatchBlock.complete();
      triageForwardAction.complete();
      settlementAction.complete();
      await Promise.allSettled([
        dbWriteAction.completion,
        lineItemSink.completion,
        triageForwardAction.completion,
        settlementAction.completion,
      ]);
      triageChannel.writer.tryComplete();
      telemetryChannel.writer.tryComplete();
      auditJoin.complete();
      await Promise.allSettled([auditAction.completion]);
      if (workerBlocks) {
        workerBlocks.scoreBlock.complete();
        workerBlocks.checksumAction.complete();
        await Promise.allSettled([workerBlocks.scoreBlock.completion, workerBlocks.checksumAction.completion]);
      }
    },
  };
}
