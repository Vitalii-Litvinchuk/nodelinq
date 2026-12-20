/**
 * Shared TypeScript contracts for the isolated ORM & NodeLINQ benchmark suite.
 * Covers the 20-column `order_events` schema, DTOs, workloads, and telemetry reports.
 */

/** Nested JSON/JSONB payload stored inside column 18 (`metadata`). */
export interface OrderEventMetadata {
  readonly ip: string;
  readonly userAgent: string;
  readonly utmSource: string;
  readonly utmCampaign: string;
  readonly tags: readonly string[];
  readonly attributes: readonly { readonly key: string; readonly value: string }[];
}

/** Full 20-column row mirroring the `order_events` table in SQLite and PostgreSQL. */
export interface OrderEventRow {
  readonly id: number;
  readonly tenant_id: number;
  readonly customer_id: number;
  readonly order_code: string;
  readonly status: string;
  readonly channel: string;
  readonly currency: string;
  readonly country_code: string;
  readonly subtotal_cents: number;
  readonly tax_cents: number;
  readonly discount_cents: number;
  readonly total_cents: number;
  readonly item_count: number;
  readonly risk_score: number;
  readonly is_priority: boolean;
  readonly is_archived: boolean;
  readonly notes: string | null;
  readonly metadata: OrderEventMetadata;
  readonly created_at: Date;
  readonly updated_at: Date;
}

/** Raw SQLite row shape before boolean/JSON/Date decoding. */
export interface RawSqliteOrderEventRow {
  readonly id: number;
  readonly tenant_id: number;
  readonly customer_id: number;
  readonly order_code: string;
  readonly status: string;
  readonly channel: string;
  readonly currency: string;
  readonly country_code: string;
  readonly subtotal_cents: number;
  readonly tax_cents: number;
  readonly discount_cents: number;
  readonly total_cents: number;
  readonly item_count: number;
  readonly risk_score: number;
  readonly is_priority: number;
  readonly is_archived: number;
  readonly notes: string | null;
  readonly metadata: string;
  readonly created_at: string;
  readonly updated_at: string;
}

/** Light 5-column projection omitting `notes` and `metadata` (W4 pushdown test). */
export interface OrderEventLightRow {
  readonly id: number;
  readonly country_code: string;
  readonly status: string;
  readonly total_cents: number;
  readonly risk_score: number;
}

/** Projected DTO produced by W1 and W2 pipelines. */
export interface OrderEventDto {
  readonly id: number;
  readonly code: string;
  readonly country: string;
  readonly netCents: number;
  readonly risk: number;
}

/** Deterministic aggregate summary used for parity checks and DCE prevention. */
export interface AggregateSummary {
  readonly count: number;
  readonly totalCents: number;
  readonly riskSumRounded: number;
}

/** Grouped summary produced by W6 (blocking orderBy + groupBy workload). */
export interface GroupedCountrySummary {
  readonly country: string;
  readonly count: number;
  readonly topTotalCents: number;
}

/** Dataset payload profile (`toast` triggers PostgreSQL TOAST > 2KB tuples on 25% of rows). */
export type DatasetProfile = 'standard' | 'toast';

/** Supported canonical dataset scales. */
export type ScaleName = 's' | 'm' | 'l';

/** Pass B allocation telemetry report captured via V8 Inspector & perf_hooks. */
export interface AllocationReport {
  readonly name: string;
  readonly iterations: number;
  readonly sampledAllocatedBytesTotal: number;
  readonly allocatedBytesPerOp: number;
  readonly gcMinorCount: number;
  readonly gcMajorCount: number;
  readonly gcTotalDurationMs: number;
  readonly retainedHeapDeltaBytes: number;
  readonly externalDeltaBytes: number;
  readonly rssDeltaBytes: number;
  readonly peakRssBytes: number;
  readonly topCallFrames: readonly { readonly functionName: string; readonly url: string; readonly bytes: number }[];
}

/** Pass A timing report produced by tinybench. */
export interface BenchEntryReport {
  readonly name: string;
  readonly workload: string;
  readonly meanMs: number;
  readonly medianMs: number;
  readonly p75Ms: number;
  readonly p99Ms: number;
  readonly opsPerSec: number;
  readonly rmePct: number;
  readonly samples: number;
}
