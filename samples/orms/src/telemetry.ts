/**
 * Pass B V8 allocation telemetry harness (Two-Pass Protocol):
 * - Samples ALL allocations including short-lived Minor/Major GC objects
 *   via `node:inspector/promises` HeapProfiler.startSampling.
 * - Tracks Minor/Major GC pauses via PerformanceObserver(['gc']).
 * - Measures retained heap delta (v8.getHeapStatistics) and external/arrayBuffers delta.
 */

import { Session } from 'node:inspector/promises';
import { constants, PerformanceObserver } from 'node:perf_hooks';
import v8 from 'node:v8';
import { BENCH_CONFIG } from './config.ts';
import type { AllocationReport } from './contracts.ts';

interface ProfileNode {
  readonly id: number;
  readonly callFrame: { readonly functionName: string; readonly url: string; readonly lineNumber: number };
  readonly selfSize: number;
  readonly children?: readonly ProfileNode[];
}

interface SamplingHeapProfile {
  readonly head: ProfileNode;
  readonly samples: readonly { readonly size: number; readonly nodeId: number; readonly ordinal: number }[];
}

function indexProfileNodes(node: ProfileNode, out: Map<number, ProfileNode['callFrame']>): void {
  out.set(node.id, node.callFrame);
  for (const child of node.children ?? []) {
    indexProfileNodes(child, out);
  }
}

function yieldToEventLoop(): Promise<void> {
  return new Promise<void>((resolve) => setImmediate(resolve));
}

/** Execute Pass B allocation profiling for a single workload function. */
export async function measureAllocations(
  name: string,
  fn: () => Promise<unknown> | unknown,
  opts: { readonly warmup: number; readonly iterations: number; readonly samplingInterval?: number },
): Promise<AllocationReport> {
  if (typeof globalThis.gc !== 'function') {
    throw new Error('Pass B allocation profiling requires Node.js to be started with --expose-gc.');
  }

  for (let i = 0; i < opts.warmup; i++) {
    await fn();
  }
  await yieldToEventLoop();
  globalThis.gc();

  let gcMinorCount = 0;
  let gcMajorCount = 0;
  let gcTotalDurationMs = 0;

  const gcObserver = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      const kind = (entry as unknown as { detail?: { kind?: number } }).detail?.kind;
      if (kind === constants.NODE_PERFORMANCE_GC_MINOR) {
        gcMinorCount++;
      }
      if (kind === constants.NODE_PERFORMANCE_GC_MAJOR) {
        gcMajorCount++;
      }
      gcTotalDurationMs += entry.duration;
    }
  });
  gcObserver.observe({ entryTypes: ['gc'] });

  const inspector = new Session();
  inspector.connect();
  await inspector.post('HeapProfiler.enable');

  const heapBefore = v8.getHeapStatistics().used_heap_size;
  const memBefore = process.memoryUsage();
  const externalBefore = memBefore.external + memBefore.arrayBuffers;
  const rssBefore = memBefore.rss;
  let peakRssBytes = rssBefore;

  await inspector.post('HeapProfiler.startSampling', {
    samplingInterval: opts.samplingInterval ?? BENCH_CONFIG.samplingIntervalBytes,
    includeObjectsCollectedByMinorGC: true,
    includeObjectsCollectedByMajorGC: true,
  });

  for (let i = 0; i < opts.iterations; i++) {
    await fn();
    const curRss = process.memoryUsage.rss();
    if (curRss > peakRssBytes) {
      peakRssBytes = curRss;
    }
  }

  await yieldToEventLoop();
  const { profile } = (await inspector.post('HeapProfiler.stopSampling')) as unknown as {
    profile: SamplingHeapProfile;
  };
  inspector.disconnect();
  const gcEntries = gcObserver.takeRecords();
  for (const entry of gcEntries) {
    const kind = (entry as unknown as { detail?: { kind?: number } }).detail?.kind;
    if (kind === constants.NODE_PERFORMANCE_GC_MINOR) {
      gcMinorCount++;
    }
    if (kind === constants.NODE_PERFORMANCE_GC_MAJOR) {
      gcMajorCount++;
    }
    gcTotalDurationMs += entry.duration;
  }
  gcObserver.disconnect();

  globalThis.gc();
  const heapAfter = v8.getHeapStatistics().used_heap_size;
  const memAfter = process.memoryUsage();
  const externalAfter = memAfter.external + memAfter.arrayBuffers;

  const nodeIndex = new Map<number, ProfileNode['callFrame']>();
  indexProfileNodes(profile.head, nodeIndex);

  let sampledAllocatedBytesTotal = 0;
  const frameTotals = new Map<string, { functionName: string; url: string; bytes: number }>();

  for (const sample of profile.samples) {
    sampledAllocatedBytesTotal += sample.size;
    const frame = nodeIndex.get(sample.nodeId);
    const functionName = frame?.functionName || '(anonymous)';
    const url = frame?.url || '(native)';
    const key = `${functionName}@${url}`;
    const existing = frameTotals.get(key) ?? { functionName, url, bytes: 0 };
    existing.bytes += sample.size;
    frameTotals.set(key, existing);
  }

  const topCallFrames = [...frameTotals.values()]
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 8);

  return {
    name,
    iterations: opts.iterations,
    sampledAllocatedBytesTotal,
    allocatedBytesPerOp: Math.round(sampledAllocatedBytesTotal / opts.iterations),
    gcMinorCount,
    gcMajorCount,
    gcTotalDurationMs: Number(gcTotalDurationMs.toFixed(3)),
    retainedHeapDeltaBytes: heapAfter - heapBefore,
    externalDeltaBytes: externalAfter - externalBefore,
    rssDeltaBytes: memAfter.rss - rssBefore,
    peakRssBytes,
    topCallFrames,
  };
}
