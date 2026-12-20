/**
 * Executes a flat PipelineStage[] over a SourceReader as a single fused push
 * pipeline with early termination, or as a lazy pull generator.
 * All helper algorithms (lookup, sort, nested sequence wrapping) are injected
 * by the CompositionRoot to preserve a strict Flat-Star DAG.
 */

import { MESSAGES, NumericPolicy, StageKind } from '../config/linq.config.ts';
import type {
  IEqualityComparer,
  NumericPolicy as NumericPolicyType,
  PipelineDeps,
  PipelineExecution,
  PipelineStage,
  SourceReader,
} from '../contracts/linq.types.ts';

interface StageRunContext {
  readonly deps: PipelineDeps;
  readonly abort: () => void;
}

/**
 * Compile a stage chain against a SourceReader into push and pull runners.
 * Uses right-to-left sink composition so upstream loops stop as soon as a
 * downstream operator (such as take or first) returns false.
 */
export function runPipeline<T>(
  reader: SourceReader<unknown>,
  stages: readonly PipelineStage[],
  deps: PipelineDeps,
): PipelineExecution<T> {
  const numericPolicy = resolveNumericPolicy(stages);
  const activeStages = stages.filter((s) => s.kind !== StageKind.Numeric);

  const tryGetCount = (): number | undefined => {
    for (let i = 0; i < activeStages.length; i++) {
      const kind = (activeStages[i] as PipelineStage).kind;
      if (kind !== StageKind.Select && kind !== StageKind.Let && kind !== StageKind.Index && kind !== StageKind.Reverse && kind !== StageKind.Shuffle && kind !== StageKind.Order) {
        return undefined;
      }
    }
    return reader.tryGetCount();
  };

  const forEachWhile = (downstream: (item: T) => boolean): void => {
    if (activeStages.length === 0) {
      reader.forEachWhile(downstream as (item: unknown) => boolean);
      return;
    }
    const runner = compileStages(reader, activeStages, deps);
    runner(downstream as (item: unknown) => boolean);
  };

  const iterate = (): Iterator<T> => {
    if (activeStages.length === 0) {
      return reader[Symbol.iterator]() as Iterator<T>;
    }
    return createPullIterator<T>(reader, activeStages, deps);
  };

  return { numericPolicy, tryGetCount, forEachWhile, iterate };
}

function resolveNumericPolicy(stages: readonly PipelineStage[]): NumericPolicyType {
  let policy: NumericPolicyType = NumericPolicy.Native;
  for (let i = 0; i < stages.length; i++) {
    const stage = stages[i] as PipelineStage;
    if (stage.kind === StageKind.Numeric) {
      policy = stage.policy;
    }
  }
  return policy;
}

function compileStages(
  reader: SourceReader<unknown>,
  stages: readonly PipelineStage[],
  deps: PipelineDeps,
): (sink: (item: unknown) => boolean) => void {
  const segments = splitAtBarrierStages(stages);
  return (finalSink: (item: unknown) => boolean): void => {
    let sourceRunner = (sink: (item: unknown) => boolean): void => {
      reader.forEachWhile(sink);
    };
    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i] as StageSegment;
      if (segment.kind === 'streaming') {
        const prev = sourceRunner;
        const streamingStages = segment.stages;
        sourceRunner = (sink: (item: unknown) => boolean): void => {
          for (let s = 0; s < streamingStages.length; s++) {
            const st = streamingStages[s] as PipelineStage;
            if (st.kind === StageKind.Take && st.count <= 0) {
              return;
            }
          }
          let stopped = false;
          const abort = (): void => {
            stopped = true;
          };
          const ctx: StageRunContext = { deps, abort };
          let composed = sink;
          for (let s = streamingStages.length - 1; s >= 0; s--) {
            composed = wrapStreamingStage(streamingStages[s] as PipelineStage, composed, ctx);
          }
          prev((item: unknown) => {
            if (stopped) {
              return false;
            }
            return composed(item) && !stopped;
          });
        };
      } else {
        const prev = sourceRunner;
        const barrier = segment.stage;
        sourceRunner = (sink: (item: unknown) => boolean): void => {
          executeBarrierStage(prev, barrier, sink, deps);
        };
      }
    }
    sourceRunner(finalSink);
  };
}

type StageSegment =
  | { readonly kind: 'streaming'; readonly stages: PipelineStage[] }
  | { readonly kind: 'barrier'; readonly stage: PipelineStage };

function isBarrierStage(stage: PipelineStage): boolean {
  return (
    stage.kind === StageKind.Reverse ||
    stage.kind === StageKind.Shuffle ||
    stage.kind === StageKind.Order ||
    stage.kind === StageKind.GroupBy ||
    stage.kind === StageKind.Chunk ||
    stage.kind === StageKind.Concat ||
    stage.kind === StageKind.RightJoin
  );
}

function splitAtBarrierStages(stages: readonly PipelineStage[]): StageSegment[] {
  const segments: StageSegment[] = [];
  let current: PipelineStage[] = [];
  for (let i = 0; i < stages.length; i++) {
    const stage = stages[i] as PipelineStage;
    if (isBarrierStage(stage)) {
      if (current.length > 0) {
        segments.push({ kind: 'streaming', stages: current });
        current = [];
      }
      segments.push({ kind: 'barrier', stage });
    } else {
      current.push(stage);
    }
  }
  if (current.length > 0) {
    segments.push({ kind: 'streaming', stages: current });
  }
  return segments;
}

function wrapStreamingStage(
  stage: PipelineStage,
  next: (item: unknown) => boolean,
  ctx: StageRunContext,
): (item: unknown) => boolean {
  switch (stage.kind) {
    case StageKind.Where: {
      let idx = 0;
      return (item: unknown) => (stage.fn(item, idx++) ? next(item) : true);
    }
    case StageKind.Select: {
      let idx = 0;
      return (item: unknown) => next(stage.fn(item, idx++));
    }
    case StageKind.SelectMany: {
      let idx = 0;
      return (item: unknown) => {
        for (const inner of stage.fn(item, idx++)) {
          if (!next(inner)) {
            return false;
          }
        }
        return true;
      };
    }
    case StageKind.Let: {
      return (item: unknown) => {
        const value = stage.fn(item);
        const extended = Object.assign({}, item as Record<string, unknown>, { [stage.key]: value });
        return next(extended);
      };
    }
    case StageKind.Skip: {
      let remaining = stage.count;
      return (item: unknown) => {
        if (remaining > 0) {
          remaining--;
          return true;
        }
        return next(item);
      };
    }
    case StageKind.Take: {
      let remaining = stage.count;
      return (item: unknown) => {
        if (remaining <= 0) {
          ctx.abort();
          return false;
        }
        remaining--;
        const keepGoing = next(item);
        if (remaining <= 0) {
          ctx.abort();
          return false;
        }
        return keepGoing;
      };
    }
    case StageKind.SkipWhile: {
      let skipping = true;
      let idx = 0;
      return (item: unknown) => {
        if (skipping) {
          if (stage.fn(item, idx++)) {
            return true;
          }
          skipping = false;
        }
        return next(item);
      };
    }
    case StageKind.TakeWhile: {
      let idx = 0;
      return (item: unknown) => {
        if (!stage.fn(item, idx++)) {
          ctx.abort();
          return false;
        }
        return next(item);
      };
    }
    case StageKind.Distinct: {
      const seen = ctx.deps.createLookup<unknown, true>(stage.comparer);
      return (item: unknown) => {
        if (seen.has(item)) {
          return true;
        }
        seen.set(item, true);
        return next(item);
      };
    }
    case StageKind.DistinctBy: {
      const seen = ctx.deps.createLookup<unknown, true>(stage.comparer);
      return (item: unknown) => {
        const key = stage.keyFn(item);
        if (seen.has(key)) {
          return true;
        }
        seen.set(key, true);
        return next(item);
      };
    }
    case StageKind.Index: {
      let idx = 0;
      return (item: unknown) => next([idx++, item] as const);
    }
    case StageKind.Zip: {
      const it = stage.other[Symbol.iterator]();
      return (item: unknown) => {
        const step = it.next();
        if (step.done) {
          ctx.abort();
          return false;
        }
        return next(stage.resultFn(item, step.value));
      };
    }
    case StageKind.Join:
      return wrapInnerJoin(stage, next, ctx.deps);
    case StageKind.LeftJoin:
      return wrapLeftJoin(stage, next, ctx.deps);
    default:
      return next;
  }
}

function indexInnerItems(
  inner: Iterable<unknown>,
  keyFn: (i: unknown) => unknown,
  deps: PipelineDeps,
  comparer?: IEqualityComparer<unknown>,
) {
  const table = deps.createLookup<unknown, unknown[]>(comparer);
  for (const item of inner) {
    const key = keyFn(item);
    const list = table.get(key);
    if (list === undefined) {
      table.set(key, [item]);
    } else {
      list.push(item);
    }
  }
  return table;
}

function wrapInnerJoin(
  stage: Extract<PipelineStage, { kind: 'join' }>,
  next: (item: unknown) => boolean,
  deps: PipelineDeps,
): (item: unknown) => boolean {
  let table: ReturnType<typeof indexInnerItems> | undefined;
  return (outer: unknown) => {
    table ??= indexInnerItems(stage.inner, stage.innerKey, deps, stage.comparer);
    const matches = table.get(stage.outerKey(outer));
    if (matches === undefined) {
      return true;
    }
    for (let i = 0; i < matches.length; i++) {
      if (!next(stage.resultFn(outer, matches[i]))) {
        return false;
      }
    }
    return true;
  };
}

function wrapLeftJoin(
  stage: Extract<PipelineStage, { kind: 'leftJoin' }>,
  next: (item: unknown) => boolean,
  deps: PipelineDeps,
): (item: unknown) => boolean {
  let table: ReturnType<typeof indexInnerItems> | undefined;
  return (outer: unknown) => {
    table ??= indexInnerItems(stage.inner, stage.innerKey, deps, stage.comparer);
    const matches = table.get(stage.outerKey(outer));
    if (matches === undefined || matches.length === 0) {
      return next(stage.resultFn(outer, undefined));
    }
    for (let i = 0; i < matches.length; i++) {
      if (!next(stage.resultFn(outer, matches[i]))) {
        return false;
      }
    }
    return true;
  };
}

function executeBarrierStage(
  upstream: (sink: (item: unknown) => boolean) => void,
  stage: PipelineStage,
  sink: (item: unknown) => boolean,
  deps: PipelineDeps,
): void {
  if (stage.kind === StageKind.Concat) {
    let keepGoing = true;
    upstream((item: unknown) => {
      keepGoing = sink(item);
      return keepGoing;
    });
    if (!keepGoing) {
      return;
    }
    for (const item of stage.other) {
      if (!sink(item)) {
        return;
      }
    }
    return;
  }

  if (stage.kind === StageKind.Chunk) {
    if (stage.size <= 0 || !Number.isInteger(stage.size)) {
      throw new RangeError(MESSAGES.invalidChunkSize);
    }
    let bucket: unknown[] = [];
    upstream((item: unknown) => {
      bucket.push(item);
      if (bucket.length === stage.size) {
        const chunk = deps.wrapChunk(bucket, stage.innerShape);
        bucket = [];
        return sink(chunk);
      }
      return true;
    });
    if (bucket.length > 0) {
      sink(deps.wrapChunk(bucket, stage.innerShape));
    }
    return;
  }

  if (stage.kind === StageKind.GroupBy) {
    const groups = deps.createLookup<unknown, unknown[]>(stage.comparer);
    upstream((item: unknown) => {
      const key = stage.keyFn(item);
      const list = groups.get(key);
      if (list === undefined) {
        groups.set(key, [item]);
      } else {
        list.push(item);
      }
      return true;
    });
    for (const [key, list] of groups.entries()) {
      if (!sink(deps.wrapGroup(key, list, stage.innerShape))) {
        return;
      }
    }
    return;
  }

  if (stage.kind === StageKind.RightJoin) {
    const outerTable = deps.createLookup<unknown, unknown[]>(stage.comparer);
    upstream((outer: unknown) => {
      const key = stage.outerKey(outer);
      const list = outerTable.get(key);
      if (list === undefined) {
        outerTable.set(key, [outer]);
      } else {
        list.push(outer);
      }
      return true;
    });
    for (const inner of stage.inner) {
      const matches = outerTable.get(stage.innerKey(inner));
      if (matches === undefined || matches.length === 0) {
        if (!sink(stage.resultFn(undefined, inner))) {
          return;
        }
      } else {
        for (let i = 0; i < matches.length; i++) {
          if (!sink(stage.resultFn(matches[i], inner))) {
            return;
          }
        }
      }
    }
    return;
  }

  const buffer: unknown[] = [];
  upstream((item: unknown) => {
    buffer.push(item);
    return true;
  });

  if (stage.kind === StageKind.Reverse) {
    for (let i = buffer.length - 1; i >= 0; i--) {
      if (!sink(buffer[i])) {
        return;
      }
    }
    return;
  }

  if (stage.kind === StageKind.Shuffle) {
    for (let i = buffer.length - 1; i > 0; i--) {
      const j = Math.floor(stage.rng() * (i + 1));
      const tmp = buffer[i];
      buffer[i] = buffer[j];
      buffer[j] = tmp;
    }
    emitAll(buffer, sink);
    return;
  }

  if (stage.kind === StageKind.Order) {
    const sorted = deps.sortAll(buffer, stage.keys);
    emitAll(sorted, sink);
  }
}

function emitAll(items: readonly unknown[], sink: (item: unknown) => boolean): void {
  for (let i = 0; i < items.length; i++) {
    if (!sink(items[i])) {
      return;
    }
  }
}

function* createPullIterator<T>(
  reader: SourceReader<unknown>,
  stages: readonly PipelineStage[],
  deps: PipelineDeps,
): Generator<T> {
  // Fast path: lazy streaming stages without barriers avoid buffering the entire stream.
  if (stages.every((s) => !isBarrierStage(s))) {
    yield* createLazyStreamingIterator<T>(reader, stages, deps);
    return;
  }
  const buffer: T[] = [];
  const runner = compileStages(reader, stages, deps);
  runner((item: unknown) => {
    buffer.push(item as T);
    return true;
  });
  for (let i = 0; i < buffer.length; i++) {
    yield buffer[i] as T;
  }
}

function* createLazyStreamingIterator<T>(
  reader: SourceReader<unknown>,
  stages: readonly PipelineStage[],
  deps: PipelineDeps,
): Generator<T> {
  const sourceIt = reader[Symbol.iterator]();
  let stopped = false;
  const abort = (): void => {
    stopped = true;
  };
  const ctx: StageRunContext = { deps, abort };
  const pending: T[] = [];
  let composed = (item: unknown): boolean => {
    pending.push(item as T);
    return true;
  };
  for (let s = stages.length - 1; s >= 0; s--) {
    composed = wrapStreamingStage(stages[s] as PipelineStage, composed, ctx);
  }
  let step = sourceIt.next();
  while (!step.done && !stopped) {
    composed(step.value);
    for (let i = 0; i < pending.length; i++) {
      yield pending[i] as T;
    }
    pending.length = 0;
    if (!stopped) {
      step = sourceIt.next();
    }
  }
  for (let i = 0; i < pending.length; i++) {
    yield pending[i] as T;
  }
}
