/**
 * FIFO BufferBlock with boundedCapacity backpressure and postponed source re-pulling.
 */

import { createRingBuffer } from '@nodelinq/core/collections/ring-buffer';
import { subscribeAbort } from '../internal/abort-hub.ts';
import type {
  DataflowBlockOptions,
  DataflowLink,
  DataflowLinkOptions,
  DataflowMessageHeader,
  DataflowMessageStatus,
  IPropagatorBlock,
  ISourceBlock,
  ITargetBlock,
} from './contracts.ts';
import { createCompletionPair, createSourceHub } from './protocol.ts';

interface PostponedOffer<T> {
  readonly header: DataflowMessageHeader;
  readonly source: ISourceBlock<T>;
}

/** Create a FIFO BufferBlock<T> supporting boundedCapacity and 2PC backpressure. */
/* @__NO_SIDE_EFFECTS__ */
export function createBufferBlock<T>(options?: DataflowBlockOptions): IPropagatorBlock<T, T> {
  const boundedCapacity = options?.boundedCapacity ?? Number.POSITIVE_INFINITY;
  if (boundedCapacity !== Number.POSITIVE_INFINITY && (!Number.isSafeInteger(boundedCapacity) || boundedCapacity <= 0)) {
    throw new RangeError('boundedCapacity must be a positive safe integer.');
  }

  const done = createCompletionPair();
  const postponed = createRingBuffer<PostponedOffer<T>>(8);
  let closed = false;
  let faulted = false;
  let faultError: unknown;
  let cleanupAbort: (() => void) | undefined;

  const checkDone = (): void => {
    if (!closed || !hub.isEmpty) return;
    cleanupAbort?.();
    if (faulted) {
      done.reject(faultError);
      hub.propagateDone(faultError);
    } else {
      done.resolve();
      hub.propagateDone();
    }
  };

  const pullPostponed = (): void => {
    while (hub.outputCount < boundedCapacity && !postponed.isEmpty && !closed) {
      const offer = postponed.shift()!;
      const res = offer.source.consumeMessage(offer.header, block);
      if (res.ok) {
        hub.enqueueOutput(res.value);
      }
    }
    checkDone();
  };

  const hub = createSourceHub<T>(() => {
    pullPostponed();
    checkDone();
  });

  const block: IPropagatorBlock<T, T> = {
    completion: done.completion,
    get inputCount(): number {
      return hub.outputCount;
    },
    offerMessage(
      header: DataflowMessageHeader,
      value: T,
      source?: ISourceBlock<T>,
      consumeToAccept?: boolean,
    ): DataflowMessageStatus {
      if (closed) return 'declined';
      if (hub.outputCount < boundedCapacity) {
        let acceptedVal = value;
        if (consumeToAccept && source !== undefined) {
          const consumed = source.consumeMessage(header, block);
          if (!consumed.ok) return 'declined';
          acceptedVal = consumed.value;
        }
        hub.enqueueOutput(acceptedVal);
        checkDone();
        return 'accepted';
      }
      if (source !== undefined) {
        postponed.pushBack({ header, source });
        return 'postponed';
      }
      return 'declined';
    },
    linkTo(
      target: ITargetBlock<T>,
      linkOptions?: DataflowLinkOptions,
      predicate?: (value: T) => boolean,
    ): DataflowLink {
      const link = hub.linkTo(target, linkOptions, predicate);
      pullPostponed();
      return link;
    },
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
      hub.clearPending();
      postponed.clear();
      checkDone();
    },
  };

  hub.attachSourceBlock(block);
  if (options?.cancellationSignal !== undefined) {
    if (options.cancellationSignal.aborted) {
      block.fault(options.cancellationSignal.reason);
    } else {
      cleanupAbort = subscribeAbort(options.cancellationSignal, () => {
        block.fault(options.cancellationSignal!.reason);
      });
    }
  }

  return block;
}
