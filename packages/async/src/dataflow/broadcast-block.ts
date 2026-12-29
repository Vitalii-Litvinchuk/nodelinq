/**
 * BroadcastBlock pushing cloned latest values to every linked target.
 */

import { DISPOSE_SYMBOL } from '@nodelinq/core/time';
import { subscribeAbort } from '../internal/abort-hub.ts';
import type {
  DataflowBlockOptions,
  DataflowConsumeResult,
  DataflowLink,
  DataflowLinkOptions,
  DataflowMessageHeader,
  DataflowMessageStatus,
  IPropagatorBlock,
  ISourceBlock,
  ITargetBlock,
} from './contracts.ts';
import { createCompletionPair, nextMessageToken } from './protocol.ts';

interface BroadcastLink<T> {
  readonly target: ITargetBlock<T>;
  readonly propagateCompletion: boolean;
  remainingMessages: number;
  readonly predicate: ((v: T) => boolean) | undefined;
  disposed: boolean;
}

/** Create a BroadcastBlock<T> that broadcasts each value to all linked targets. */
/* @__NO_SIDE_EFFECTS__ */
export function createBroadcastBlock<T>(
  cloningFunction?: (value: T) => T,
  options?: DataflowBlockOptions,
): IPropagatorBlock<T, T> {
  const clone = cloningFunction ?? ((x: T): T => x);
  const done = createCompletionPair();
  const links: BroadcastLink<T>[] = [];
  let hasValue = false;
  let latestValue!: T;
  let currentHeader: DataflowMessageHeader = 0;
  let closed = false;
  let faulted = false;
  let faultError: unknown;
  let cleanupAbort: (() => void) | undefined;

  const propagateTermination = (): void => {
    for (let i = 0; i < links.length; i++) {
      const l = links[i]!;
      if (!l.disposed && l.propagateCompletion) {
        if (faulted) l.target.fault(faultError);
        else l.target.complete();
      }
    }
  };

  const offerToLink = (l: BroadcastLink<T>): void => {
    if (!hasValue || l.disposed || l.remainingMessages === 0) return;
    const copy = clone(latestValue);
    if (l.predicate !== undefined && !l.predicate(copy)) return;
    const st = l.target.offerMessage(currentHeader, copy, block, false);
    if (st === 'accepted' && l.remainingMessages > 0) {
      l.remainingMessages--;
      if (l.remainingMessages === 0) l.disposed = true;
    }
  };

  const block: IPropagatorBlock<T, T> = {
    completion: done.completion,
    offerMessage(
      header: DataflowMessageHeader,
      value: T,
      source?: ISourceBlock<T>,
      consumeToAccept?: boolean,
    ): DataflowMessageStatus {
      if (closed) return 'declined';
      let accepted = value;
      if (consumeToAccept && source !== undefined) {
        const consumed = source.consumeMessage(header, block);
        if (!consumed.ok) return 'declined';
        accepted = consumed.value;
      }
      hasValue = true;
      latestValue = accepted;
      currentHeader = nextMessageToken();
      for (let i = 0; i < links.length; i++) {
        offerToLink(links[i]!);
      }
      return 'accepted';
    },
    linkTo(
      target: ITargetBlock<T>,
      linkOptions?: DataflowLinkOptions,
      predicate?: (value: T) => boolean,
    ): DataflowLink {
      const link: BroadcastLink<T> = {
        target,
        propagateCompletion: linkOptions?.propagateCompletion === true,
        remainingMessages: linkOptions?.maxMessages ?? -1,
        predicate,
        disposed: false,
      };
      if (linkOptions?.append === false) links.unshift(link);
      else links.push(link);

      if (hasValue) offerToLink(link);
      if (closed && link.propagateCompletion && !link.disposed) {
        if (faulted) target.fault(faultError);
        else target.complete();
      }
      const dispose = (): void => {
        if (link.disposed) return;
        link.disposed = true;
        const idx = links.indexOf(link);
        if (idx !== -1) links.splice(idx, 1);
      };
      return { dispose, [DISPOSE_SYMBOL]: dispose };
    },
    reserveMessage(header: DataflowMessageHeader): boolean {
      return hasValue && header === currentHeader;
    },
    consumeMessage(header: DataflowMessageHeader): DataflowConsumeResult<T> {
      if (!hasValue || header !== currentHeader) return { ok: false };
      return { ok: true, value: clone(latestValue) };
    },
    releaseReservation(): void {},
    complete(): void {
      if (closed) return;
      closed = true;
      cleanupAbort?.();
      done.resolve();
      propagateTermination();
    },
    fault(err: unknown): void {
      if (closed) return;
      closed = true;
      faulted = true;
      faultError = err;
      cleanupAbort?.();
      done.reject(err);
      propagateTermination();
    },
  };

  if (options?.cancellationSignal !== undefined) {
    if (options.cancellationSignal.aborted) block.fault(options.cancellationSignal.reason);
    else cleanupAbort = subscribeAbort(options.cancellationSignal, () => block.fault(options.cancellationSignal!.reason));
  }

  return block;
}
