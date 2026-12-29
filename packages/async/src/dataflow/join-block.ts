/**
 * Deadlock-free JoinBlock supporting greedy: true and 2PC greedy: false coordination.
 */

import { createRingBuffer } from '@nodelinq/core/collections/ring-buffer';
import { subscribeAbort } from '../internal/abort-hub.ts';
import type {
  DataflowMessageHeader,
  DataflowMessageStatus,
  GroupingDataflowBlockOptions,
  ISourceBlock,
  ITargetBlock,
  JoinBlock,
} from './contracts.ts';
import { createCompletionPair, createSourceHub } from './protocol.ts';

interface PostponedPortOffer<T> {
  readonly header: DataflowMessageHeader;
  readonly source: ISourceBlock<T>;
}

/** Create a 2-input JoinBlock<T1, T2> emitting paired tuples. */
/* @__NO_SIDE_EFFECTS__ */
export function createJoinBlock<T1, T2>(options?: GroupingDataflowBlockOptions): JoinBlock<T1, T2> {
  const greedy = options?.greedy !== false;
  const maxGroups = options?.maxNumberOfGroups ?? Number.POSITIVE_INFINITY;
  const done = createCompletionPair();

  const q1 = createRingBuffer<T1>(8);
  const q2 = createRingBuffer<T2>(8);
  const p1 = createRingBuffer<PostponedPortOffer<T1>>(8);
  const p2 = createRingBuffer<PostponedPortOffer<T2>>(8);

  let target1Done = false;
  let target2Done = false;
  let closed = false;
  let faulted = false;
  let faultError: unknown;
  let groupsEmitted = 0;
  let cleanupAbort: (() => void) | undefined;

  const checkDone = (): void => {
    const canStillPair = greedy
      ? (!q1.isEmpty || !target1Done) && (!q2.isEmpty || !target2Done)
      : (!p1.isEmpty || !target1Done) && (!p2.isEmpty || !target2Done);
    if (!closed && (!canStillPair || (target1Done && target2Done) || groupsEmitted >= maxGroups)) {
      if (target1Done && target2Done) {
        closed = true;
      } else if (!canStillPair) {
        closed = true;
      }
    }
    if (!closed) return;
    if (faulted) {
      cleanupAbort?.();
      done.reject(faultError);
      hub.propagateDone(faultError);
      return;
    }
    if (hub.isEmpty) {
      cleanupAbort?.();
      done.resolve();
      hub.propagateDone();
    }
  };

  const hub = createSourceHub<readonly [T1, T2]>(() => checkDone());

  const tryEmitGreedy = (): void => {
    while (!q1.isEmpty && !q2.isEmpty && groupsEmitted < maxGroups && !faulted) {
      const a = q1.shift() as T1;
      const b = q2.shift() as T2;
      groupsEmitted++;
      hub.enqueueOutput([a, b] as const);
    }
    checkDone();
  };

  let emitting2PC = false;

  const tryEmitNonGreedy2PC = (): void => {
    if (emitting2PC) return;
    emitting2PC = true;
    try {
      while (!p1.isEmpty && !p2.isEmpty && groupsEmitted < maxGroups && !faulted) {
        const o1 = p1.peekFront()!;
        const o2 = p2.peekFront()!;

        if (!o1.source.reserveMessage(o1.header, target1)) {
          p1.shift();
          continue;
        }
        if (!o2.source.reserveMessage(o2.header, target2)) {
          o1.source.releaseReservation(o1.header, target1);
          p2.shift();
          continue;
        }

        p1.shift();
        p2.shift();
        const c1 = o1.source.consumeMessage(o1.header, target1);
        const c2 = o2.source.consumeMessage(o2.header, target2);

        if (c1.ok && c2.ok) {
          groupsEmitted++;
          hub.enqueueOutput([c1.value, c2.value] as const);
        }
      }
    } finally {
      emitting2PC = false;
    }
    checkDone();
  };

  const target1: ITargetBlock<T1> = {
    completion: done.completion,
    get inputCount(): number {
      return greedy ? q1.length : p1.length;
    },
    offerMessage(
      header: DataflowMessageHeader,
      value: T1,
      source?: ISourceBlock<T1>,
      consumeToAccept?: boolean,
    ): DataflowMessageStatus {
      if (closed || faulted || target1Done || groupsEmitted >= maxGroups) return 'declined';
      if (!greedy && source !== undefined && !consumeToAccept) {
        p1.pushBack({ header, source });
        tryEmitNonGreedy2PC();
        return 'postponed';
      }
      let accepted = value;
      if (consumeToAccept && source !== undefined) {
        const res = source.consumeMessage(header, target1);
        if (!res.ok) return 'declined';
        accepted = res.value;
      }
      q1.pushBack(accepted);
      tryEmitGreedy();
      return 'accepted';
    },
    complete(): void {
      target1Done = true;
      checkDone();
    },
    fault(err: unknown): void {
      block.fault(err);
    },
  };

  const target2: ITargetBlock<T2> = {
    completion: done.completion,
    get inputCount(): number {
      return greedy ? q2.length : p2.length;
    },
    offerMessage(
      header: DataflowMessageHeader,
      value: T2,
      source?: ISourceBlock<T2>,
      consumeToAccept?: boolean,
    ): DataflowMessageStatus {
      if (closed || faulted || target2Done || groupsEmitted >= maxGroups) return 'declined';
      if (!greedy && source !== undefined && !consumeToAccept) {
        p2.pushBack({ header, source });
        tryEmitNonGreedy2PC();
        return 'postponed';
      }
      let accepted = value;
      if (consumeToAccept && source !== undefined) {
        const res = source.consumeMessage(header, target2);
        if (!res.ok) return 'declined';
        accepted = res.value;
      }
      q2.pushBack(accepted);
      tryEmitGreedy();
      return 'accepted';
    },
    complete(): void {
      target2Done = true;
      checkDone();
    },
    fault(err: unknown): void {
      block.fault(err);
    },
  };

  const block: JoinBlock<T1, T2> = {
    target1,
    target2,
    completion: done.completion,
    get outputCount(): number {
      return hub.outputCount;
    },
    linkTo: (target, linkOptions, predicate) => hub.linkTo(target, linkOptions, predicate),
    consumeMessage: (h, t) => hub.consumeMessage(h, t),
    reserveMessage: (h, t) => hub.reserveMessage(h, t),
    releaseReservation: (h, t) => hub.releaseReservation(h, t),
    complete(): void {
      target1Done = true;
      target2Done = true;
      closed = true;
      checkDone();
    },
    fault(err: unknown): void {
      if (faulted) return;
      closed = true;
      faulted = true;
      faultError = err;
      q1.clear();
      q2.clear();
      p1.clear();
      p2.clear();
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
