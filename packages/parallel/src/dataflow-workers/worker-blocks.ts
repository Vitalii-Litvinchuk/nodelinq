/**
 * Multi-core Dataflow TransformBlock and ActionBlock backed by static ESM worker_threads
 * (no eval, no new Function; supports ensureOrdered, boundedCapacity, and transferables).
 */

import { Worker, type Transferable as WorkerTransferableNode } from 'node:worker_threads';
import { DISPOSE_SYMBOL } from '@nodelinq/core/time';
import type {
  WorkerActionBlockOptions,
  WorkerDataflowConsumeResult,
  WorkerDataflowLink,
  WorkerDataflowLinkOptions,
  WorkerDataflowSource,
  WorkerDataflowTarget,
  WorkerPropagatorBlock,
  WorkerTransformBlockOptions,
} from './contracts.ts';
import type { WorkerTaskRequest, WorkerTaskResponse } from './worker-block-entry.ts';

let nextToken = 1;
function nextHeader(): number {
  const n = nextToken;
  nextToken = n >= 0x7fffffff ? 1 : n + 1;
  return n;
}

interface ActiveWorkerLink<T> {
  readonly target: WorkerDataflowTarget<T>;
  readonly propagateCompletion: boolean;
  remainingMessages: number;
  readonly predicate: ((v: T) => boolean) | undefined;
  disposed: boolean;
}

/** Create a static-ESM worker_threads TransformBlock<TIn, TOut> structurally compatible with Dataflow. */
/* @__NO_SIDE_EFFECTS__ */
export function createWorkerTransformBlock<TIn, TOut>(
  options: WorkerTransformBlockOptions<TIn>,
): WorkerPropagatorBlock<TIn, TOut> {
  const maxDop = options.maxDegreeOfParallelism ?? 2;
  const boundedCapacity = options.boundedCapacity ?? Number.POSITIVE_INFINITY;
  const ensureOrdered = options.ensureOrdered !== false;
  const moduleUrl = options.processor.moduleUrl instanceof URL
    ? options.processor.moduleUrl.href
    : String(options.processor.moduleUrl);
  const exportName = options.processor.exportName;

  if (!Number.isSafeInteger(maxDop) || maxDop <= 0) {
    throw new RangeError('maxDegreeOfParallelism must be a positive safe integer.');
  }
  if (boundedCapacity !== Number.POSITIVE_INFINITY && (!Number.isSafeInteger(boundedCapacity) || boundedCapacity <= 0)) {
    throw new RangeError('boundedCapacity must be a positive safe integer.');
  }

  let resolveDone!: () => void;
  let rejectDone!: (err: unknown) => void;
  const completion = new Promise<void>((res, rej) => {
    resolveDone = res;
    rejectDone = rej;
  });

  const workerUrl = new URL(
    import.meta.url.endsWith('.ts') ? './worker-block-entry.ts' : './worker-block-entry.js',
    import.meta.url,
  );
  const workers: Worker[] = [];
  const idleWorkers: Worker[] = [];
  const inFlight = new Map<number, { resolve: (v: TOut) => void; reject: (e: unknown) => void }>();
  let nextTaskId = 1;

  const ensureWorker = (): Worker => {
    if (idleWorkers.length > 0) return idleWorkers.pop()!;
    if (workers.length < maxDop) {
      const w = new Worker(workerUrl);
      w.on('message', (msg: WorkerTaskResponse) => {
        const entry = inFlight.get(msg.id);
        inFlight.delete(msg.id);
        if (!faulted) idleWorkers.push(w);
        if (entry !== undefined) {
          if (msg.ok) entry.resolve(msg.result as TOut);
          else entry.reject(new Error(msg.error ?? 'Worker block execution failed.'));
        }
        pump();
      });
      w.on('error', (err) => {
        for (const [, entry] of inFlight) {
          entry.reject(err);
        }
        inFlight.clear();
        activeCount = 0;
        block.fault(err);
      });
      workers.push(w);
      return w;
    }
    return workers[0]!;
  };

  const terminateWorkers = async (): Promise<void> => {
    const list = workers.splice(0, workers.length);
    idleWorkers.length = 0;
    await Promise.all(list.map((w) => w.terminate().catch(() => 0)));
  };

  const inputQueue: Array<{ readonly seq: number; readonly value: TIn }> = [];
  const postponed: Array<{ readonly header: number; readonly source: WorkerDataflowSource<TIn> }> = [];
  const reorderBuffer = new Map<number, TOut>();
  const outQueue: Array<{ readonly header: number; readonly value: TOut; reservedBy?: WorkerDataflowTarget<TOut>; consumed: boolean }> = [];
  const outByHeader = new Map<number, { readonly header: number; readonly value: TOut; reservedBy?: WorkerDataflowTarget<TOut>; consumed: boolean }>();
  const links: ActiveWorkerLink<TOut>[] = [];

  let nextSeq = 0;
  let nextEmitSeq = 0;
  let activeCount = 0;
  let closed = false;
  let faulted = false;
  let faultError: unknown;
  let settled = false;

  const settleIfDone = (): void => {
    if (settled || !closed) return;
    if (faulted && activeCount === 0) {
      settled = true;
      void terminateWorkers().then(() => {
        rejectDone(faultError);
        for (const l of links) {
          if (!l.disposed && l.propagateCompletion) l.target.fault(faultError);
        }
      });
      return;
    }
    if (!faulted && activeCount === 0 && inputQueue.length === 0 && reorderBuffer.size === 0 && outByHeader.size === 0) {
      settled = true;
      void terminateWorkers().then(() => {
        resolveDone();
        for (const l of links) {
          if (!l.disposed && l.propagateCompletion) l.target.complete();
        }
      });
    }
  };

  const dropConsumed = (): void => {
    while (outQueue.length > 0 && outQueue[0]!.consumed) {
      const m = outQueue.shift()!;
      outByHeader.delete(m.header);
    }
  };

  const flushOutputs = (): void => {
    dropConsumed();
    while (outQueue.length > 0 && links.length > 0) {
      const msg = outQueue[0]!;
      if (msg.consumed || msg.reservedBy !== undefined) break;
      let progressed = false;
      for (const l of links) {
        if (l.disposed || l.remainingMessages === 0) continue;
        if (l.predicate !== undefined && !l.predicate(msg.value)) continue;
        const st = l.target.offerMessage(msg.header, msg.value, block, false);
        if (st === 'accepted') {
          msg.consumed = true;
          if (l.remainingMessages > 0) {
            l.remainingMessages--;
            if (l.remainingMessages === 0) l.disposed = true;
          }
          dropConsumed();
          progressed = true;
          break;
        }
        if (msg.consumed || msg.reservedBy !== undefined) {
          progressed = true;
          break;
        }
      }
      if (!progressed) break;
    }
    settleIfDone();
  };

  const pullPostponed = (): void => {
    while (!closed && !faulted && activeCount + inputQueue.length < boundedCapacity && postponed.length > 0) {
      const p = postponed.shift()!;
      const c = p.source.consumeMessage(p.header, block);
      if (c.ok) inputQueue.push({ seq: nextSeq++, value: c.value });
    }
  };

  const emitOrdered = (seq: number, out: TOut): void => {
    const pushOut = (val: TOut): void => {
      const m = { header: nextHeader(), value: val, consumed: false };
      outQueue.push(m);
      outByHeader.set(m.header, m);
    };
    if (!ensureOrdered) {
      pushOut(out);
      flushOutputs();
      return;
    }
    reorderBuffer.set(seq, out);
    while (reorderBuffer.has(nextEmitSeq)) {
      const ready = reorderBuffer.get(nextEmitSeq)!;
      reorderBuffer.delete(nextEmitSeq);
      nextEmitSeq++;
      pushOut(ready);
    }
    flushOutputs();
  };

  const pump = (): void => {
    if (faulted) {
      settleIfDone();
      return;
    }
    while (activeCount < maxDop && inputQueue.length > 0) {
      const worker = idleWorkers.length > 0 || workers.length < maxDop ? ensureWorker() : undefined;
      if (worker === undefined) break;
      const item = inputQueue.shift()!;
      activeCount++;
      pullPostponed();
      const id = nextTaskId++;
      const req: WorkerTaskRequest = { id, moduleUrl, exportName, payload: item.value };
      const transfers = options.transferables?.(item.value);

      const p = new Promise<TOut>((resolve, reject) => {
        inFlight.set(id, { resolve, reject });
        try {
          if (transfers !== undefined && transfers.length > 0) {
            worker.postMessage(req, transfers as unknown as readonly WorkerTransferableNode[]);
          } else {
            worker.postMessage(req);
          }
        } catch {
          // Graceful fallback to structured clone without transferables
          worker.postMessage(req);
        }
      });

      p.then(
        (res) => {
          activeCount--;
          if (!faulted) emitOrdered(item.seq, res);
          pullPostponed();
          pump();
          settleIfDone();
        },
        (err) => {
          activeCount--;
          block.fault(err);
        },
      );
    }
    settleIfDone();
  };

  const block: WorkerPropagatorBlock<TIn, TOut> = {
    completion,
    get inputCount(): number {
      return inputQueue.length;
    },
    offerMessage(header, value, source, consumeToAccept) {
      if (closed || faulted) return 'declined';
      if (activeCount + inputQueue.length < boundedCapacity) {
        let accepted = value;
        if (consumeToAccept && source !== undefined) {
          const c = source.consumeMessage(header, block);
          if (!c.ok) return 'declined';
          accepted = c.value;
        }
        inputQueue.push({ seq: nextSeq++, value: accepted });
        pump();
        return 'accepted';
      }
      if (source !== undefined) {
        postponed.push({ header, source });
        return 'postponed';
      }
      return 'declined';
    },
    linkTo(target, linkOptions, predicate): WorkerDataflowLink {
      const link: ActiveWorkerLink<TOut> = {
        target,
        propagateCompletion: linkOptions?.propagateCompletion === true,
        remainingMessages: linkOptions?.maxMessages ?? -1,
        predicate,
        disposed: false,
      };
      if (linkOptions?.append === false) links.unshift(link);
      else links.push(link);
      flushOutputs();
      const dispose = (): void => {
        if (link.disposed) return;
        link.disposed = true;
        const idx = links.indexOf(link);
        if (idx !== -1) links.splice(idx, 1);
      };
      return { dispose, [DISPOSE_SYMBOL]: dispose };
    },
    reserveMessage(header, target): boolean {
      const m = outByHeader.get(header);
      if (m === undefined || m.consumed || (m.reservedBy !== undefined && m.reservedBy !== target)) {
        return false;
      }
      m.reservedBy = target;
      return true;
    },
    consumeMessage(header, target): WorkerDataflowConsumeResult<TOut> {
      const m = outByHeader.get(header);
      if (m === undefined || m.consumed) return { ok: false };
      if (m.reservedBy !== undefined && m.reservedBy !== target) return { ok: false };
      m.consumed = true;
      m.reservedBy = undefined;
      dropConsumed();
      if (outQueue.length > 0) flushOutputs();
      settleIfDone();
      return { ok: true, value: m.value };
    },
    releaseReservation(header, target): void {
      const m = outByHeader.get(header);
      if (m !== undefined && !m.consumed && m.reservedBy === target) {
        m.reservedBy = undefined;
        flushOutputs();
      }
    },
    complete(): void {
      if (closed) return;
      closed = true;
      settleIfDone();
    },
    fault(err: unknown): void {
      if (faulted) return;
      closed = true;
      faulted = true;
      faultError = err;
      inputQueue.length = 0;
      postponed.length = 0;
      reorderBuffer.clear();
      outQueue.length = 0;
      outByHeader.clear();
      settleIfDone();
    },
  };

  if (options.cancellationSignal !== undefined) {
    if (options.cancellationSignal.aborted) block.fault(options.cancellationSignal.reason);
    else options.cancellationSignal.addEventListener('abort', () => block.fault(options.cancellationSignal!.reason), { once: true });
  }

  return block;
}

/** Create a static-ESM worker_threads terminal ActionBlock<TIn>. */
/* @__NO_SIDE_EFFECTS__ */
export function createWorkerActionBlock<TIn>(
  options: WorkerActionBlockOptions<TIn>,
): WorkerDataflowTarget<TIn> {
  const inner = createWorkerTransformBlock<TIn, void>(options);
  // Drain transform outputs immediately since terminal ActionBlock has no downstream targets
  inner.linkTo({
    completion: inner.completion,
    offerMessage: () => 'accepted',
    complete: () => {},
    fault: () => {},
  });
  return {
    completion: inner.completion,
    get inputCount(): number | undefined {
      return inner.inputCount;
    },
    offerMessage: (h, v, s, c) => inner.offerMessage(h, v, s, c),
    complete: () => inner.complete(),
    fault: (e) => inner.fault(e),
  };
}
