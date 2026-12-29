/**
 * Shared Dataflow source/target linking, 2PC reservation/consumption protocol,
 * completion settlement, and sendAsync/receiveAsync helpers.
 */

import { createRingBuffer, type RingBuffer } from '@nodelinq/core/collections/ring-buffer';
import { DISPOSE_SYMBOL } from '@nodelinq/core/time';
import { subscribeAbort } from '../internal/abort-hub.ts';
import type {
  DataflowConsumeResult,
  DataflowLink,
  DataflowLinkOptions,
  DataflowMessageHeader,
  DataflowMessageStatus,
  ISourceBlock,
  ITargetBlock,
} from './contracts.ts';

let nextHeaderToken = 1;

/** Allocate a monotonic positive DataflowMessageHeader token. */
export function nextMessageToken(): DataflowMessageHeader {
  const token = nextHeaderToken;
  nextHeaderToken = token >= 0x7fffffff ? 1 : token + 1;
  return token;
}

/** Create an idempotent completion Promise controller. */
/* @__NO_SIDE_EFFECTS__ */
export function createCompletionPair(): {
  readonly completion: Promise<void>;
  readonly resolve: () => void;
  readonly reject: (err: unknown) => void;
  readonly isSettled: () => boolean;
} {
  let settled = false;
  let res!: () => void;
  let rej!: (err: unknown) => void;
  const completion = new Promise<void>((resolve, reject) => {
    res = resolve;
    rej = reject;
  });
  return {
    completion,
    resolve(): void {
      if (settled) return;
      settled = true;
      res();
    },
    reject(err: unknown): void {
      if (settled) return;
      settled = true;
      rej(err);
    },
    isSettled: () => settled,
  };
}

interface OutboundMessage<T> {
  readonly header: DataflowMessageHeader;
  readonly value: T;
  reservedBy: ITargetBlock<T> | undefined;
  consumed: boolean;
}

interface ActiveLink<T> {
  readonly target: ITargetBlock<T>;
  readonly propagateCompletion: boolean;
  remainingMessages: number;
  readonly predicate: ((v: T) => boolean) | undefined;
  disposed: boolean;
}

/** Managed FIFO output queue + 2PC linked target dispatcher for ISourceBlock implementations. */
export interface SourceHub<TOut> {
  readonly outputCount: number;
  readonly isEmpty: boolean;
  enqueueOutput(value: TOut): void;
  flushToTargets(): void;
  clearPending(): void;
  propagateDone(faultError?: unknown): void;
  attachSourceBlock(owner: ISourceBlock<TOut>): void;
  linkTo(
    target: ITargetBlock<TOut>,
    linkOptions?: DataflowLinkOptions,
    predicate?: (value: TOut) => boolean,
  ): DataflowLink;
  consumeMessage(header: DataflowMessageHeader, target: ITargetBlock<TOut>): DataflowConsumeResult<TOut>;
  reserveMessage(header: DataflowMessageHeader, target: ITargetBlock<TOut>): boolean;
  releaseReservation(header: DataflowMessageHeader, target: ITargetBlock<TOut>): void;
}

/** Create a RingBuffer-backed SourceHub with 2PC message reservation and link filtering. */
/* @__NO_SIDE_EFFECTS__ */
export function createSourceHub<TOut>(onOutputDrained?: () => void): SourceHub<TOut> {
  const queue: RingBuffer<OutboundMessage<TOut>> = createRingBuffer<OutboundMessage<TOut>>(16);
  const byHeader = new Map<DataflowMessageHeader, OutboundMessage<TOut>>();
  const links: ActiveLink<TOut>[] = [];
  let sourceOwner: ISourceBlock<TOut> | undefined;
  let flushing = false;
  let done = false;
  let doneFaulted = false;
  let doneError: unknown;

  const dropConsumedFront = (): void => {
    let removedAny = false;
    while (!queue.isEmpty) {
      const front = queue.peekFront()!;
      if (!front.consumed) break;
      queue.shift();
      byHeader.delete(front.header);
      removedAny = true;
    }
    if (removedAny && queue.isEmpty) {
      onOutputDrained?.();
    }
  };

  const offerHeadToLinks = (): boolean => {
    dropConsumedFront();
    if (queue.isEmpty || links.length === 0 || sourceOwner === undefined) {
      return false;
    }
    const msg = queue.peekFront()!;
    if (msg.reservedBy !== undefined || msg.consumed) {
      return false;
    }

    for (let i = 0; i < links.length; i++) {
      const link = links[i]!;
      if (link.disposed || link.remainingMessages === 0) {
        continue;
      }
      if (link.predicate !== undefined && !link.predicate(msg.value)) {
        continue;
      }
      const status = link.target.offerMessage(msg.header, msg.value, sourceOwner, false);
      if (status === 'accepted') {
        msg.consumed = true;
        if (link.remainingMessages > 0) {
          link.remainingMessages--;
          if (link.remainingMessages === 0) {
            link.disposed = true;
          }
        }
        dropConsumedFront();
        return true;
      }
      if (msg.consumed || msg.reservedBy !== undefined) {
        return true;
      }
    }
    return false;
  };

  const flushToTargets = (): void => {
    if (flushing) return;
    flushing = true;
    try {
      while (!queue.isEmpty) {
        const progressed = offerHeadToLinks();
        if (!progressed) break;
      }
    } finally {
      flushing = false;
    }
    if (done && queue.isEmpty) {
      for (let i = 0; i < links.length; i++) {
        const link = links[i]!;
        if (!link.disposed && link.propagateCompletion) {
          if (doneFaulted) link.target.fault(doneError);
          else link.target.complete();
        }
      }
    }
  };

  return {
    get outputCount(): number {
      return byHeader.size;
    },
    get isEmpty(): boolean {
      dropConsumedFront();
      return queue.isEmpty;
    },
    attachSourceBlock(owner: ISourceBlock<TOut>): void {
      sourceOwner = owner;
    },
    enqueueOutput(value: TOut): void {
      const msg: OutboundMessage<TOut> = {
        header: nextMessageToken(),
        value,
        reservedBy: undefined,
        consumed: false,
      };
      queue.pushBack(msg);
      byHeader.set(msg.header, msg);
      flushToTargets();
    },
    flushToTargets,
    clearPending(): void {
      queue.clear();
      byHeader.clear();
    },
    propagateDone(faultError?: unknown): void {
      if (done) return;
      done = true;
      if (faultError !== undefined) {
        doneFaulted = true;
        doneError = faultError;
      }
      flushToTargets();
    },
    linkTo(
      target: ITargetBlock<TOut>,
      linkOptions?: DataflowLinkOptions,
      predicate?: (value: TOut) => boolean,
    ): DataflowLink {
      const maxMsgs = linkOptions?.maxMessages ?? -1;
      const link: ActiveLink<TOut> = {
        target,
        propagateCompletion: linkOptions?.propagateCompletion === true,
        remainingMessages: maxMsgs,
        predicate,
        disposed: false,
      };
      if (linkOptions?.append === false) {
        links.unshift(link);
      } else {
        links.push(link);
      }
      flushToTargets();

      const dispose = (): void => {
        if (link.disposed) return;
        link.disposed = true;
        const idx = links.indexOf(link);
        if (idx !== -1) links.splice(idx, 1);
      };
      return { dispose, [DISPOSE_SYMBOL]: dispose };
    },
    reserveMessage(header: DataflowMessageHeader, target: ITargetBlock<TOut>): boolean {
      const msg = byHeader.get(header);
      if (msg === undefined || msg.consumed || (msg.reservedBy !== undefined && msg.reservedBy !== target)) {
        return false;
      }
      msg.reservedBy = target;
      return true;
    },
    consumeMessage(header: DataflowMessageHeader, target: ITargetBlock<TOut>): DataflowConsumeResult<TOut> {
      const msg = byHeader.get(header);
      if (msg === undefined || msg.consumed) {
        return { ok: false };
      }
      if (msg.reservedBy !== undefined && msg.reservedBy !== target) {
        return { ok: false };
      }
      msg.consumed = true;
      msg.reservedBy = undefined;
      for (let i = 0; i < links.length; i++) {
        const l = links[i]!;
        if (!l.disposed && l.target === target && l.remainingMessages > 0) {
          l.remainingMessages--;
          if (l.remainingMessages === 0) l.disposed = true;
          break;
        }
      }
      dropConsumedFront();
      if (!flushing && !queue.isEmpty) {
        flushToTargets();
      }
      return { ok: true, value: msg.value };
    },
    releaseReservation(header: DataflowMessageHeader, target: ITargetBlock<TOut>): void {
      const msg = byHeader.get(header);
      if (msg !== undefined && !msg.consumed && msg.reservedBy === target) {
        msg.reservedBy = undefined;
        flushToTargets();
      }
    },
  };
}

/** Asynchronously send an item to a target block, handling postponed capacity cleanly. */
export function sendAsync<T>(target: ITargetBlock<T>, item: T, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) {
    return Promise.reject(signal.reason);
  }
  const directStatus = target.offerMessage(nextMessageToken(), item, undefined, false);
  if (directStatus === 'accepted') {
    return Promise.resolve(true);
  }
  if (directStatus === 'declined') {
    return Promise.resolve(false);
  }

  return new Promise<boolean>((resolve, reject) => {
    let settled = false;
    let cleanupAbort: (() => void) | undefined;

    const finish = (ok: boolean): void => {
      if (settled) return;
      settled = true;
      cleanupAbort?.();
      resolve(ok);
    };

    const tempSource: ISourceBlock<T> = {
      completion: Promise.resolve(),
      linkTo: () => ({ dispose: () => {}, [DISPOSE_SYMBOL]: () => {} }),
      reserveMessage: () => !settled,
      releaseReservation: () => {},
      consumeMessage(): DataflowConsumeResult<T> {
        if (settled) return { ok: false };
        finish(true);
        return { ok: true, value: item };
      },
    };

    if (signal !== undefined) {
      cleanupAbort = subscribeAbort(signal, () => {
        if (settled) return;
        settled = true;
        reject(signal.reason);
      });
    }

    const st = target.offerMessage(nextMessageToken(), item, tempSource, true);
    if (st === 'accepted') {
      finish(true);
    } else if (st === 'declined') {
      finish(false);
    }
  });
}

/** Asynchronously receive the next available item from a source block. */
export function receiveAsync<T>(source: ISourceBlock<T>, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) {
    return Promise.reject(signal.reason);
  }
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    let link: DataflowLink | undefined;
    let cleanupAbort: (() => void) | undefined;

    const disposeSub = (): void => {
      link?.dispose();
      cleanupAbort?.();
    };

    const consumerTarget: ITargetBlock<T> = {
      completion: source.completion,
      offerMessage(header: DataflowMessageHeader, value: T, msgSource?: ISourceBlock<T>, consumeToAccept?: boolean): DataflowMessageStatus {
        if (settled) return 'declined';
        if (consumeToAccept && msgSource !== undefined) {
          const consumed = msgSource.consumeMessage(header, consumerTarget);
          if (!consumed.ok) return 'declined';
          settled = true;
          disposeSub();
          resolve(consumed.value);
          return 'accepted';
        }
        settled = true;
        disposeSub();
        resolve(value);
        return 'accepted';
      },
      complete(): void {
        if (settled) return;
        settled = true;
        disposeSub();
        reject(new Error('Source block completed without supplying a message.'));
      },
      fault(err: unknown): void {
        if (settled) return;
        settled = true;
        disposeSub();
        reject(err);
      },
    };

    if (signal !== undefined) {
      cleanupAbort = subscribeAbort(signal, () => {
        if (settled) return;
        settled = true;
        disposeSub();
        reject(signal.reason);
      });
    }

    link = source.linkTo(consumerTarget, { maxMessages: 1, propagateCompletion: true });
    if (!settled) {
      source.completion.then(
        () => consumerTarget.complete(),
        (err) => consumerTarget.fault(err),
      );
    }
  });
}
