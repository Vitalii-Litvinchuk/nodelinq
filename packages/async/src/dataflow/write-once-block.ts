/**
 * WriteOnceBlock latching the very first accepted value forever and declining subsequent writes.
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

interface WriteOnceLink<T> {
  readonly target: ITargetBlock<T>;
  readonly propagateCompletion: boolean;
  remainingMessages: number;
  readonly predicate: ((v: T) => boolean) | undefined;
  disposed: boolean;
}

/** Create a WriteOnceBlock<T> accepting at most one message and broadcasting it immutably. */
/* @__NO_SIDE_EFFECTS__ */
export function createWriteOnceBlock<T>(
  cloningFunction?: (value: T) => T,
  options?: DataflowBlockOptions,
): IPropagatorBlock<T, T> {
  const clone = cloningFunction ?? ((x: T): T => x);
  const done = createCompletionPair();
  const links: WriteOnceLink<T>[] = [];
  let hasValue = false;
  let latchedValue!: T;
  const latchedHeader = nextMessageToken();
  let closed = false;
  let faulted = false;
  let faultError: unknown;
  let cleanupAbort: (() => void) | undefined;

  const deliverToLink = (l: WriteOnceLink<T>): void => {
    if (!hasValue || l.disposed || l.remainingMessages === 0) return;
    const copy = clone(latchedValue);
    if (l.predicate !== undefined && !l.predicate(copy)) return;
    const st = l.target.offerMessage(latchedHeader, copy, block, false);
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
      if (closed || hasValue) return 'declined';
      let accepted = value;
      if (consumeToAccept && source !== undefined) {
        const consumed = source.consumeMessage(header, block);
        if (!consumed.ok) return 'declined';
        accepted = consumed.value;
      }
      hasValue = true;
      latchedValue = accepted;
      closed = true;
      cleanupAbort?.();
      for (let i = 0; i < links.length; i++) {
        deliverToLink(links[i]!);
        const l = links[i]!;
        if (!l.disposed && l.propagateCompletion) l.target.complete();
      }
      done.resolve();
      return 'accepted';
    },
    linkTo(
      target: ITargetBlock<T>,
      linkOptions?: DataflowLinkOptions,
      predicate?: (value: T) => boolean,
    ): DataflowLink {
      const link: WriteOnceLink<T> = {
        target,
        propagateCompletion: linkOptions?.propagateCompletion === true,
        remainingMessages: linkOptions?.maxMessages ?? -1,
        predicate,
        disposed: false,
      };
      if (linkOptions?.append === false) links.unshift(link);
      else links.push(link);

      if (hasValue) deliverToLink(link);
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
    reserveMessage: (header) => hasValue && header === latchedHeader,
    consumeMessage(header: DataflowMessageHeader): DataflowConsumeResult<T> {
      if (!hasValue || header !== latchedHeader) return { ok: false };
      return { ok: true, value: clone(latchedValue) };
    },
    releaseReservation(): void {},
    complete(): void {
      if (closed) return;
      closed = true;
      cleanupAbort?.();
      done.resolve();
      for (let i = 0; i < links.length; i++) {
        const l = links[i]!;
        if (!l.disposed && l.propagateCompletion) l.target.complete();
      }
    },
    fault(err: unknown): void {
      if (closed) return;
      closed = true;
      faulted = true;
      faultError = err;
      cleanupAbort?.();
      done.reject(err);
      for (let i = 0; i < links.length; i++) {
        const l = links[i]!;
        if (!l.disposed && l.propagateCompletion) l.target.fault(err);
      }
    },
  };

  if (options?.cancellationSignal !== undefined) {
    if (options.cancellationSignal.aborted) block.fault(options.cancellationSignal.reason);
    else cleanupAbort = subscribeAbort(options.cancellationSignal, () => block.fault(options.cancellationSignal!.reason));
  }

  return block;
}
