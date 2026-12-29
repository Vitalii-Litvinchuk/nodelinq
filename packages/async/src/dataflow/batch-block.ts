/**
 * BatchBlock grouping items into T[] arrays with greedy/non-greedy 2PC support and triggerBatch().
 */

import { subscribeAbort } from '../internal/abort-hub.ts';
import type {
  BatchBlock,
  DataflowMessageHeader,
  DataflowMessageStatus,
  GroupingDataflowBlockOptions,
  ISourceBlock,
} from './contracts.ts';
import { createCompletionPair, createSourceHub } from './protocol.ts';

interface PostponedBatchOffer<T> {
  readonly header: DataflowMessageHeader;
  readonly source: ISourceBlock<T>;
}

/** Create a BatchBlock<T> collecting fixed-size batches and flushing partial remainder on completion. */
/* @__NO_SIDE_EFFECTS__ */
export function createBatchBlock<T>(
  batchSize: number,
  options?: GroupingDataflowBlockOptions,
): BatchBlock<T> {
  if (!Number.isSafeInteger(batchSize) || batchSize <= 0) {
    throw new RangeError('batchSize must be a positive safe integer.');
  }
  const greedy = options?.greedy !== false;
  const maxGroups = options?.maxNumberOfGroups ?? Number.POSITIVE_INFINITY;
  const done = createCompletionPair();
  let currentBatch: T[] = [];
  const postponed: PostponedBatchOffer<T>[] = [];
  let groupsProduced = 0;
  let closed = false;
  let faulted = false;
  let faultError: unknown;
  let cleanupAbort: (() => void) | undefined;

  const checkDone = (): void => {
    if (!closed) return;
    if (faulted) {
      cleanupAbort?.();
      done.reject(faultError);
      hub.propagateDone(faultError);
      return;
    }
    if (currentBatch.length === 0 && hub.isEmpty) {
      cleanupAbort?.();
      done.resolve();
      hub.propagateDone();
    }
  };

  const hub = createSourceHub<T[]>(() => checkDone());

  const flushCurrent = (): void => {
    if (currentBatch.length === 0) return;
    const out = currentBatch;
    currentBatch = [];
    groupsProduced++;
    hub.enqueueOutput(out);
    if (groupsProduced >= maxGroups) {
      closed = true;
    }
    checkDone();
  };

  const tryCommitNonGreedyBatch = (): void => {
    while (postponed.length >= batchSize && !closed && !faulted) {
      const candidates = postponed.slice(0, batchSize);
      const reserved: PostponedBatchOffer<T>[] = [];
      let allReserved = true;

      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i]!;
        if (c.source.reserveMessage(c.header, block)) {
          reserved.push(c);
        } else {
          allReserved = false;
          // Drop stale unreservable offer
          const idx = postponed.indexOf(c);
          if (idx !== -1) postponed.splice(idx, 1);
          break;
        }
      }

      if (!allReserved) {
        for (let i = 0; i < reserved.length; i++) {
          const r = reserved[i]!;
          r.source.releaseReservation(r.header, block);
        }
        continue;
      }

      const batch: T[] = [];
      for (let i = 0; i < reserved.length; i++) {
        const r = reserved[i]!;
        const idx = postponed.indexOf(r);
        if (idx !== -1) postponed.splice(idx, 1);
        const consumed = r.source.consumeMessage(r.header, block);
        if (consumed.ok) batch.push(consumed.value);
      }

      if (batch.length > 0) {
        groupsProduced++;
        hub.enqueueOutput(batch);
        if (groupsProduced >= maxGroups) closed = true;
        checkDone();
      }
    }
  };

  const block: BatchBlock<T> = {
    batchSize,
    completion: done.completion,
    get outputCount(): number {
      return hub.outputCount;
    },
    offerMessage(
      header: DataflowMessageHeader,
      value: T,
      source?: ISourceBlock<T>,
      consumeToAccept?: boolean,
    ): DataflowMessageStatus {
      if (closed || faulted || groupsProduced >= maxGroups) return 'declined';

      if (!greedy && source !== undefined && !consumeToAccept) {
        postponed.push({ header, source });
        tryCommitNonGreedyBatch();
        return 'postponed';
      }

      let accepted = value;
      if (consumeToAccept && source !== undefined) {
        const consumed = source.consumeMessage(header, block);
        if (!consumed.ok) return 'declined';
        accepted = consumed.value;
      }
      currentBatch.push(accepted);
      if (currentBatch.length >= batchSize) {
        flushCurrent();
      }
      return 'accepted';
    },
    triggerBatch(): void {
      flushCurrent();
    },
    linkTo: (target, linkOptions, predicate) => hub.linkTo(target, linkOptions, predicate),
    consumeMessage: (h, t) => hub.consumeMessage(h, t),
    reserveMessage: (h, t) => hub.reserveMessage(h, t),
    releaseReservation: (h, t) => hub.releaseReservation(h, t),
    complete(): void {
      if (closed) return;
      closed = true;
      flushCurrent();
      checkDone();
    },
    fault(err: unknown): void {
      if (closed) return;
      closed = true;
      faulted = true;
      faultError = err;
      currentBatch = [];
      postponed.length = 0;
      hub.clearPending();
      checkDone();
    },
  };

  hub.attachSourceBlock(block);
  if (options?.cancellationSignal !== undefined) {
    if (options.cancellationSignal.aborted) block.fault(options.cancellationSignal.reason);
    else cleanupAbort = subscribeAbort(options.cancellationSignal, () => block.fault(options.cancellationSignal!.reason));
  }

  return block;
}
