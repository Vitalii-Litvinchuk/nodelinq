/**
 * Fixed-window latency telemetry backed by @nodelinq/core/collections/ring-buffer.
 */

import { createRingBuffer } from '@nodelinq/core/collections/ring-buffer';

export interface LatencySummary {
  readonly count: number;
  readonly p50Ms: number;
  readonly p95Ms: number;
}

export interface TelemetryWindow {
  record(latencyMs: number): void;
  snapshot(): LatencySummary;
  clear(): void;
}

/** Track recent clearing latencies in O(1) bounded memory. */
export function createTelemetryWindow(maxSamples = 1024): TelemetryWindow {
  const ring = createRingBuffer<number>(maxSamples);
  const samples: number[] = [];

  return {
    record(latencyMs: number): void {
      const clean = Number.isFinite(latencyMs) && latencyMs >= 0 ? latencyMs : 0;
      if (ring.length >= maxSamples) {
        ring.shift();
        samples.shift();
      }
      ring.pushBack(clean);
      samples.push(clean);
    },
    snapshot(): LatencySummary {
      const len = samples.length;
      if (len === 0) {
        return { count: 0, p50Ms: 0, p95Ms: 0 };
      }
      const sorted = samples.slice().sort((a, b) => a - b);
      const p50Idx = Math.min(len - 1, Math.floor(len * 0.5));
      const p95Idx = Math.min(len - 1, Math.floor(len * 0.95));
      return {
        count: ring.length,
        p50Ms: Number((sorted[p50Idx] ?? 0).toFixed(2)),
        p95Ms: Number((sorted[p95Idx] ?? 0).toFixed(2)),
      };
    },
    clear(): void {
      ring.clear();
      samples.length = 0;
    },
  };
}
