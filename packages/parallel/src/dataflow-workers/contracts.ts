/**
 * Structural duck-typed contracts for @nodelinq/parallel/dataflow-workers
 * compatible with @nodelinq/async/dataflow without importing @nodelinq/async.
 */

/** Structural 2PC consume result. */
export type WorkerDataflowConsumeResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false };

/** Structural disposable link handle. */
export interface WorkerDataflowLink {
  dispose(): void;
  [Symbol.dispose](): void;
}

/** Structural link options matching @nodelinq/async/dataflow. */
export interface WorkerDataflowLinkOptions {
  readonly propagateCompletion?: boolean;
  readonly maxMessages?: number;
  readonly append?: boolean;
}

/** Structural source block contract. */
export interface WorkerDataflowSource<TOut> {
  readonly completion: Promise<void>;
  linkTo(
    target: WorkerDataflowTarget<TOut>,
    linkOptions?: WorkerDataflowLinkOptions,
    predicate?: (value: TOut) => boolean,
  ): WorkerDataflowLink;
  consumeMessage(header: number, target: WorkerDataflowTarget<TOut>): WorkerDataflowConsumeResult<TOut>;
  reserveMessage(header: number, target: WorkerDataflowTarget<TOut>): boolean;
  releaseReservation(header: number, target: WorkerDataflowTarget<TOut>): void;
}

/** Structural target block contract. */
export interface WorkerDataflowTarget<TIn> {
  readonly completion: Promise<void>;
  readonly inputCount?: number;
  offerMessage(
    header: number,
    value: TIn,
    source?: WorkerDataflowSource<TIn>,
    consumeToAccept?: boolean,
  ): 'accepted' | 'declined' | 'postponing' | 'postponed';
  complete(): void;
  fault(error: unknown): void;
}

/** Structural propagator block compatible with Dataflow linkTo(). */
export type WorkerPropagatorBlock<TIn, TOut> = WorkerDataflowTarget<TIn> & WorkerDataflowSource<TOut>;

/** Static ESM processor descriptor (CSP-safe: zero eval(), zero new Function()). */
export interface WorkerModuleProcessor {
  readonly moduleUrl: string | URL;
  readonly exportName: string;
}

/** Transferable handle accepted by Node worker_threads / Web Worker postMessage. */
export type WorkerTransferable = ArrayBuffer | object;

/** Options for createWorkerTransformBlock(). */
export interface WorkerTransformBlockOptions<TIn> {
  readonly processor: WorkerModuleProcessor;
  readonly maxDegreeOfParallelism?: number;
  readonly boundedCapacity?: number;
  readonly ensureOrdered?: boolean;
  readonly cancellationSignal?: AbortSignal;
  readonly transferables?: (item: TIn) => readonly WorkerTransferable[];
}

/** Options for createWorkerActionBlock(). */
export interface WorkerActionBlockOptions<TIn> {
  readonly processor: WorkerModuleProcessor;
  readonly maxDegreeOfParallelism?: number;
  readonly boundedCapacity?: number;
  readonly cancellationSignal?: AbortSignal;
  readonly transferables?: (item: TIn) => readonly WorkerTransferable[];
}
