/**
 * TransformManyBlock (1 -> N) flattening Iterable or AsyncIterable outputs
 * with boundedCapacity, maxDegreeOfParallelism, and ensureOrdered.
 */

import { createRingBuffer } from '@nodelinq/core/collections/ring-buffer';
import { subscribeAbort } from '../internal/abort-hub.ts';
import type {
  DataflowLink,
  DataflowLinkOptions,
  DataflowMessageHeader,
  DataflowMessageStatus,
  ExecutionDataflowBlockOptions,
  IPropagatorBlock,
  ISourceBlock,
  ITargetBlock,
} from './contracts.ts';
import { createCompletionPair, createSourceHub } from './protocol.ts';

interface PendingManyInput<TIn> {
  readonly seq: number;
  readonly value: TIn;
}

interface PostponedManyInput<TIn> {
  readonly header: DataflowMessageHeader;
  readonly source: ISourceBlock<TIn>;
}

async function collectExpanded<TOut>(res: Iterable<TOut> | AsyncIterable<TOut>): Promise<TOut[]> {
  if (Symbol.iterator in res && !(Symbol.asyncIterator in res)) {
    return Array.from(res as Iterable<TOut>);
  }
  const items: TOut[] = [];
  for await (const el of res as AsyncIterable<TOut>) {
    items.push(el);
  }
  return items;
}

/** Create a 1->N TransformManyBlock<TIn, TOut> supporting Iterable and AsyncIterable results. */
/* @__NO_SIDE_EFFECTS__ */
export function createTransformManyBlock<TIn, TOut>(
  transform: (item: TIn) => Iterable<TOut> | AsyncIterable<TOut> | Promise<Iterable<TOut>>,
  options?: ExecutionDataflowBlockOptions,
): IPropagatorBlock<TIn, TOut> {
  const maxDop = options?.maxDegreeOfParallelism ?? 1;
  const boundedCapacity = options?.boundedCapacity ?? Number.POSITIVE_INFINITY;
  const ensureOrdered = options?.ensureOrdered !== false;

  if (!Number.isSafeInteger(maxDop) || maxDop <= 0) {
    throw new RangeError('maxDegreeOfParallelism must be a positive safe integer.');
  }
  if (boundedCapacity !== Number.POSITIVE_INFINITY && (!Number.isSafeInteger(boundedCapacity) || boundedCapacity <= 0)) {
    throw new RangeError('boundedCapacity must be a positive safe integer.');
  }

  const done = createCompletionPair();
  const inputQueue = createRingBuffer<PendingManyInput<TIn>>(16);
  const postponed = createRingBuffer<PostponedManyInput<TIn>>(8);
  const reorderBuffer = new Map<number, TOut[]>();

  let nextInputSeq = 0;
  let nextEmitSeq = 0;
  let activeWorkers = 0;
  let closed = false;
  let faulted = false;
  let faultError: unknown;
  let cleanupAbort: (() => void) | undefined;

  const checkDone = (): void => {
    if (!closed) return;
    if (faulted) {
      if (activeWorkers === 0) {
        cleanupAbort?.();
        done.reject(faultError);
        hub.propagateDone(faultError);
      }
      return;
    }
    if (activeWorkers === 0 && inputQueue.isEmpty && reorderBuffer.size === 0 && hub.isEmpty) {
      cleanupAbort?.();
      done.resolve();
      hub.propagateDone();
    }
  };

  const pullPostponed = (): void => {
    while (!closed && !faulted && activeWorkers + inputQueue.length < boundedCapacity && !postponed.isEmpty) {
      const p = postponed.shift()!;
      const res = p.source.consumeMessage(p.header, block);
      if (res.ok) inputQueue.pushBack({ seq: nextInputSeq++, value: res.value });
    }
  };

  const hub = createSourceHub<TOut>(() => {
    pullPostponed();
    checkDone();
  });

  const emitListOrdered = (seq: number, outs: readonly TOut[]): void => {
    if (!ensureOrdered) {
      for (let i = 0; i < outs.length; i++) hub.enqueueOutput(outs[i]!);
      return;
    }
    reorderBuffer.set(seq, outs as TOut[]);
    while (reorderBuffer.has(nextEmitSeq)) {
      const ready = reorderBuffer.get(nextEmitSeq)!;
      reorderBuffer.delete(nextEmitSeq);
      nextEmitSeq++;
      for (let i = 0; i < ready.length; i++) hub.enqueueOutput(ready[i]!);
    }
  };

  const pump = (): void => {
    if (faulted) {
      checkDone();
      return;
    }
    while (activeWorkers < maxDop && !inputQueue.isEmpty) {
      const item = inputQueue.shift()!;
      activeWorkers++;
      pullPostponed();
      Promise.resolve()
        .then(() => transform(item.value))
        .then((res) => collectExpanded(res))
        .then(
          (outs) => {
            activeWorkers--;
            if (!faulted) emitListOrdered(item.seq, outs);
            pullPostponed();
            pump();
            checkDone();
          },
          (err) => {
            activeWorkers--;
            block.fault(err);
          },
        );
    }
    checkDone();
  };

  const block: IPropagatorBlock<TIn, TOut> = {
    completion: done.completion,
    get inputCount(): number {
      return inputQueue.length;
    },
    offerMessage(
      header: DataflowMessageHeader,
      value: TIn,
      source?: ISourceBlock<TIn>,
      consumeToAccept?: boolean,
    ): DataflowMessageStatus {
      if (closed || faulted) return 'declined';
      if (activeWorkers + inputQueue.length < boundedCapacity) {
        let accepted = value;
        if (consumeToAccept && source !== undefined) {
          const consumed = source.consumeMessage(header, block);
          if (!consumed.ok) return 'declined';
          accepted = consumed.value;
        }
        inputQueue.pushBack({ seq: nextInputSeq++, value: accepted });
        pump();
        return 'accepted';
      }
      if (source !== undefined) {
        postponed.pushBack({ header, source });
        return 'postponed';
      }
      return 'declined';
    },
    linkTo: (target, linkOptions, predicate) => hub.linkTo(target, linkOptions, predicate),
    consumeMessage: (h, t) => hub.consumeMessage(h, t),
    reserveMessage: (h, t) => hub.reserveMessage(h, t),
    releaseReservation: (h, t) => hub.releaseReservation(h, t),
    complete(): void {
      if (closed) return;
      closed = true;
      checkDone();
    },
    fault(err: unknown): void {
      if (closed) return;
      closed = true;
      faulted = true;
      faultError = err;
      inputQueue.clear();
      postponed.clear();
      reorderBuffer.clear();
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
