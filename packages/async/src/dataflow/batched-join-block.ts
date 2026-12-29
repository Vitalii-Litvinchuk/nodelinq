/**
 * BatchedJoinBlock grouping heterogeneous inputs from target1 & target2 into [T1[], T2[]] batches.
 */

import { subscribeAbort } from '../internal/abort-hub.ts';
import type {
  BatchedJoinBlock,
  DataflowMessageHeader,
  DataflowMessageStatus,
  GroupingDataflowBlockOptions,
  ISourceBlock,
  ITargetBlock,
} from './contracts.ts';
import { createCompletionPair, createSourceHub } from './protocol.ts';

/** Create a BatchedJoinBlock<T1, T2> emitting [T1[], T2[]] every batchSize combined items. */
/* @__NO_SIDE_EFFECTS__ */
export function createBatchedJoinBlock<T1, T2>(
  batchSize: number,
  options?: GroupingDataflowBlockOptions,
): BatchedJoinBlock<T1, T2> {
  if (!Number.isSafeInteger(batchSize) || batchSize <= 0) {
    throw new RangeError('batchSize must be a positive safe integer.');
  }
  const done = createCompletionPair();
  let bucket1: T1[] = [];
  let bucket2: T2[] = [];
  let t1Done = false;
  let t2Done = false;
  let closed = false;
  let faulted = false;
  let faultError: unknown;
  let cleanupAbort: (() => void) | undefined;

  const checkDone = (): void => {
    if (t1Done && t2Done && !closed) {
      closed = true;
      flushCurrent();
    }
    if (!closed) return;
    if (faulted) {
      cleanupAbort?.();
      done.reject(faultError);
      hub.propagateDone(faultError);
      return;
    }
    if (bucket1.length === 0 && bucket2.length === 0 && hub.isEmpty) {
      cleanupAbort?.();
      done.resolve();
      hub.propagateDone();
    }
  };

  const hub = createSourceHub<readonly [T1[], T2[]]>(() => checkDone());

  const flushCurrent = (): void => {
    if (bucket1.length === 0 && bucket2.length === 0) return;
    const out = [bucket1, bucket2] as const;
    bucket1 = [];
    bucket2 = [];
    hub.enqueueOutput(out);
  };

  const maybeFlush = (): void => {
    if (bucket1.length + bucket2.length >= batchSize) {
      flushCurrent();
    }
  };

  const target1: ITargetBlock<T1> = {
    completion: done.completion,
    offerMessage(
      header: DataflowMessageHeader,
      value: T1,
      source?: ISourceBlock<T1>,
      consumeToAccept?: boolean,
    ): DataflowMessageStatus {
      if (closed || faulted || t1Done) return 'declined';
      let accepted = value;
      if (consumeToAccept && source !== undefined) {
        const consumed = source.consumeMessage(header, target1);
        if (!consumed.ok) return 'declined';
        accepted = consumed.value;
      }
      bucket1.push(accepted);
      maybeFlush();
      return 'accepted';
    },
    complete(): void {
      t1Done = true;
      checkDone();
    },
    fault(err: unknown): void {
      block.fault(err);
    },
  };

  const target2: ITargetBlock<T2> = {
    completion: done.completion,
    offerMessage(
      header: DataflowMessageHeader,
      value: T2,
      source?: ISourceBlock<T2>,
      consumeToAccept?: boolean,
    ): DataflowMessageStatus {
      if (closed || faulted || t2Done) return 'declined';
      let accepted = value;
      if (consumeToAccept && source !== undefined) {
        const consumed = source.consumeMessage(header, target2);
        if (!consumed.ok) return 'declined';
        accepted = consumed.value;
      }
      bucket2.push(accepted);
      maybeFlush();
      return 'accepted';
    },
    complete(): void {
      t2Done = true;
      checkDone();
    },
    fault(err: unknown): void {
      block.fault(err);
    },
  };

  const block: BatchedJoinBlock<T1, T2> = {
    target1,
    target2,
    batchSize,
    completion: done.completion,
    get outputCount(): number {
      return hub.outputCount;
    },
    linkTo: (target, linkOptions, predicate) => hub.linkTo(target, linkOptions, predicate),
    consumeMessage: (h, t) => hub.consumeMessage(h, t),
    reserveMessage: (h, t) => hub.reserveMessage(h, t),
    releaseReservation: (h, t) => hub.releaseReservation(h, t),
    complete(): void {
      t1Done = true;
      t2Done = true;
      checkDone();
    },
    fault(err: unknown): void {
      if (faulted) return;
      closed = true;
      faulted = true;
      faultError = err;
      bucket1 = [];
      bucket2 = [];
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
