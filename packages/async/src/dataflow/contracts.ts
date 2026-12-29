/**
 * Public contracts for @nodelinq/async/dataflow (TPL Dataflow 2PC parity).
 */

/** Unique positive token identifying a single message offer in 2PC Dataflow transfers. */
export type DataflowMessageHeader = number;

/** Response returned synchronously from ITargetBlock.offerMessage(). */
export type DataflowMessageStatus = 'accepted' | 'declined' | 'postponing' | 'postponed';

/** Result returned by ISourceBlock.consumeMessage(). */
export type DataflowConsumeResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false };

/** Base options shared by all Dataflow blocks. */
export interface DataflowBlockOptions {
  readonly boundedCapacity?: number;
  readonly cancellationSignal?: AbortSignal;
}

/** Options for ActionBlock, TransformBlock, and TransformManyBlock. */
export interface ExecutionDataflowBlockOptions extends DataflowBlockOptions {
  readonly maxDegreeOfParallelism?: number;
  readonly singleProducerConstrained?: boolean;
  readonly ensureOrdered?: boolean;
}

/** Options for BatchBlock, JoinBlock, and BatchedJoinBlock. */
export interface GroupingDataflowBlockOptions extends DataflowBlockOptions {
  readonly greedy?: boolean;
  readonly maxNumberOfGroups?: number;
}

/** Options configuring ISourceBlock.linkTo(). */
export interface DataflowLinkOptions {
  readonly propagateCompletion?: boolean;
  readonly maxMessages?: number;
  readonly append?: boolean;
}

/** Disposable handle representing a source -> target link. */
export interface DataflowLink {
  dispose(): void;
  [Symbol.dispose](): void;
}

/** Consumer side of a Dataflow node. */
export interface ITargetBlock<TIn> {
  readonly completion: Promise<void>;
  readonly inputCount?: number;
  offerMessage(
    header: DataflowMessageHeader,
    value: TIn,
    source?: ISourceBlock<TIn>,
    consumeToAccept?: boolean,
  ): DataflowMessageStatus;
  complete(): void;
  fault(error: unknown): void;
}

/** Producer side of a Dataflow node supporting 2PC reserve/consume/release. */
export interface ISourceBlock<TOut> {
  readonly completion: Promise<void>;
  linkTo(
    target: ITargetBlock<TOut>,
    linkOptions?: DataflowLinkOptions,
    predicate?: (value: TOut) => boolean,
  ): DataflowLink;
  consumeMessage(
    header: DataflowMessageHeader,
    target: ITargetBlock<TOut>,
  ): DataflowConsumeResult<TOut>;
  reserveMessage(header: DataflowMessageHeader, target: ITargetBlock<TOut>): boolean;
  releaseReservation(header: DataflowMessageHeader, target: ITargetBlock<TOut>): void;
}

/** Combined target + source block interface. */
export type IPropagatorBlock<TIn, TOut> = ITargetBlock<TIn> & ISourceBlock<TOut>;

/** Grouping BatchBlock facade adding explicit triggerBatch(). */
export interface BatchBlock<T> extends IPropagatorBlock<T, T[]> {
  readonly batchSize: number;
  readonly outputCount: number;
  triggerBatch(): void;
}

/** 2-input JoinBlock facade exposing target1, target2, and output ISourceBlock. */
export interface JoinBlock<T1, T2> extends ISourceBlock<readonly [T1, T2]> {
  readonly target1: ITargetBlock<T1>;
  readonly target2: ITargetBlock<T2>;
  readonly outputCount: number;
  complete(): void;
  fault(error: unknown): void;
}

/** 2-input BatchedJoinBlock facade grouping pairs up to batchSize items per batch. */
export interface BatchedJoinBlock<T1, T2> extends ISourceBlock<readonly [T1[], T2[]]> {
  readonly target1: ITargetBlock<T1>;
  readonly target2: ITargetBlock<T2>;
  readonly batchSize: number;
  readonly outputCount: number;
  complete(): void;
  fault(error: unknown): void;
}
