/**
 * Terminal ActionBlock executing synchronous/async handlers with boundedCapacity & maxDegreeOfParallelism.
 */

import { createRingBuffer } from '@nodelinq/core/collections/ring-buffer';
import { subscribeAbort } from '../internal/abort-hub.ts';
import type {
  DataflowMessageHeader,
  DataflowMessageStatus,
  ExecutionDataflowBlockOptions,
  ISourceBlock,
  ITargetBlock,
} from './contracts.ts';
import { createCompletionPair } from './protocol.ts';

interface PostponedInput<T> {
  readonly header: DataflowMessageHeader;
  readonly source: ISourceBlock<T>;
}

/** Create a terminal ActionBlock<T> running action per item within maxDegreeOfParallelism. */
/* @__NO_SIDE_EFFECTS__ */
export function createActionBlock<T>(
  action: (item: T) => void | Promise<void>,
  options?: ExecutionDataflowBlockOptions,
): ITargetBlock<T> {
  const maxDop = options?.maxDegreeOfParallelism ?? 1;
  const boundedCapacity = options?.boundedCapacity ?? Number.POSITIVE_INFINITY;
  if (!Number.isSafeInteger(maxDop) || maxDop <= 0) {
    throw new RangeError('maxDegreeOfParallelism must be a positive safe integer.');
  }
  if (boundedCapacity !== Number.POSITIVE_INFINITY && (!Number.isSafeInteger(boundedCapacity) || boundedCapacity <= 0)) {
    throw new RangeError('boundedCapacity must be a positive safe integer.');
  }

  const done = createCompletionPair();
  const inputQueue = createRingBuffer<T>(16);
  const postponed = createRingBuffer<PostponedInput<T>>(8);
  let activeWorkers = 0;
  let closed = false;
  let faulted = false;
  let faultError: unknown;
  let cleanupAbort: (() => void) | undefined;

  const trySettle = (): void => {
    if (!closed || activeWorkers > 0) return;
    if (!faulted && !inputQueue.isEmpty) return;
    cleanupAbort?.();
    if (faulted) done.reject(faultError);
    else done.resolve();
  };

  const pullPostponed = (): void => {
    while (!closed && !faulted && activeWorkers + inputQueue.length < boundedCapacity && !postponed.isEmpty) {
      const p = postponed.shift()!;
      const res = p.source.consumeMessage(p.header, block);
      if (res.ok) inputQueue.pushBack(res.value);
    }
  };

  const pump = (): void => {
    if (faulted) {
      trySettle();
      return;
    }
    while (activeWorkers < maxDop && !inputQueue.isEmpty) {
      const item = inputQueue.shift() as T;
      activeWorkers++;
      pullPostponed();
      Promise.resolve()
        .then(() => action(item))
        .then(
          () => {
            activeWorkers--;
            pullPostponed();
            pump();
            trySettle();
          },
          (err) => {
            activeWorkers--;
            block.fault(err);
          },
        );
    }
    trySettle();
  };

  const block: ITargetBlock<T> = {
    completion: done.completion,
    get inputCount(): number {
      return inputQueue.length;
    },
    offerMessage(
      header: DataflowMessageHeader,
      value: T,
      source?: ISourceBlock<T>,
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
        inputQueue.pushBack(accepted);
        pump();
        return 'accepted';
      }
      if (source !== undefined) {
        postponed.pushBack({ header, source });
        return 'postponed';
      }
      return 'declined';
    },
    complete(): void {
      if (closed) return;
      closed = true;
      trySettle();
    },
    fault(err: unknown): void {
      if (closed) return;
      closed = true;
      faulted = true;
      faultError = err;
      inputQueue.clear();
      postponed.clear();
      trySettle();
    },
  };

  if (options?.cancellationSignal !== undefined) {
    if (options.cancellationSignal.aborted) block.fault(options.cancellationSignal.reason);
    else cleanupAbort = subscribeAbort(options.cancellationSignal, () => block.fault(options.cancellationSignal!.reason));
  }

  return block;
}
