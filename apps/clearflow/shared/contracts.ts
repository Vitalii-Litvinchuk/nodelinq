/**
 * Shared domain contracts between ClearFlow server, CLI, and Operations Desk UI.
 */

import type {
  AuthVerdictKind,
  CustomerTierKind,
  ExecutionSourceKind,
  FaultModeKind,
  OrderStatusKind,
  TrafficScenarioKind,
  TriageDecisionKind,
} from './config.ts';

/** Raw transaction envelope accepted by /api/ingest and ingress channels. */
export interface RawOrderInput {
  readonly id: string;
  readonly merchantId: string;
  readonly customerName: string;
  readonly email: string;
  readonly country: string;
  readonly currency: string;
  readonly amountCents: number;
  readonly binPrefix: string;
  readonly itemCount: number;
  readonly tier: CustomerTierKind;
  readonly note: string;
  readonly createdAtMs: number;
  readonly items?: readonly OrderLineItem[];
}

export interface OrderLineItem {
  readonly sku: string;
  readonly unitPriceCents: number;
  readonly qty: number;
}

/** Normalized order produced by @nodelinq/core domain atom. */
export interface NormalizedOrder {
  readonly id: string;
  readonly merchantId: string;
  readonly customerName: string;
  readonly email: string;
  readonly country: string;
  readonly currency: string;
  readonly amountCents: number;
  readonly feeCents: number;
  readonly usdCents: number;
  readonly binPrefix: string;
  readonly itemCount: number;
  readonly tier: CustomerTierKind;
  readonly note: string;
  readonly createdAtMs: number;
  readonly scanFlags: readonly string[];
  readonly slaDueAtMs: number;
  readonly priorityRank: number;
  readonly items: readonly OrderLineItem[];
}

/** Response fetched from the loopback Partner Gateway via resilience pipeline. */
export interface PartnerAuthResult {
  readonly orderId: string;
  readonly authVerdict: AuthVerdictKind;
  readonly authCode: string;
  readonly fxRate: number;
  readonly binRiskScore: number;
  readonly providerLatencyMs: number;
  readonly executionSource: ExecutionSourceKind;
  readonly correlationId: string;
}

/** Fully scored clearing record stored in SQLite/PostgreSQL and broadcast to LiveView. */
export interface ClearedOrderRecord {
  readonly id: string;
  readonly merchantId: string;
  readonly customerName: string;
  readonly country: string;
  readonly currency: string;
  readonly amountCents: number;
  readonly usdCents: number;
  readonly feeCents: number;
  readonly riskScore: number;
  readonly marginScore: number;
  readonly status: OrderStatusKind;
  readonly decision: TriageDecisionKind;
  readonly rank: string;
  readonly note: string;
  readonly scanFlags: readonly string[];
  readonly authCode: string;
  readonly executionSource: ExecutionSourceKind;
  readonly version: number;
  readonly updatedAtMs: number;
  readonly createdAtMs: number;
}

/** Row shape exposed inside the Solid.js @nodelinq/grid Operations Desk. */
export interface TriageRow {
  readonly id: string;
  readonly merchantId: string;
  readonly customerName: string;
  readonly country: string;
  readonly amountUsd: number;
  readonly riskScore: number;
  readonly status: OrderStatusKind;
  readonly decision: TriageDecisionKind;
  readonly note: string;
  readonly rank: string;
  readonly version: number;
  readonly executionSource: ExecutionSourceKind;
  readonly scanFlagsText: string;
}

/** Database flat row persisted via SQLite / PostgreSQL & @nodelinq/queryable. */
export interface DbOrderRow {
  readonly id: string;
  readonly merchant_id: string;
  readonly customer_name: string;
  readonly country: string;
  readonly currency: string;
  readonly amount_cents: number;
  readonly usd_cents: number;
  readonly fee_cents: number;
  readonly risk_score: number;
  readonly margin_score: number;
  readonly status: string;
  readonly decision: string;
  readonly rank: string;
  readonly note: string;
  readonly scan_flags: string;
  readonly auth_code: string;
  readonly used_fallback: number;
  readonly version: number;
  readonly updated_at_ms: number;
  readonly created_at_ms: number;
}

/** Operator decision mutation submitted in a batch to POST /api/decisions. */
export interface DecisionPatchRequest {
  readonly id: string;
  readonly expectedVersion: number;
  readonly status?: OrderStatusKind;
  readonly decision?: TriageDecisionKind;
  readonly note?: string;
  readonly rank?: string;
}

/** Per-item outcome returned in HTTP 200 or HTTP 207 Multi-Status responses. */
export type DecisionPatchResult =
  | {
      readonly kind: 'ok';
      readonly id: string;
      readonly httpStatus: 200;
      readonly record: ClearedOrderRecord;
    }
  | {
      readonly kind: 'err';
      readonly id: string;
      readonly httpStatus: 404 | 409;
      readonly error: string;
      readonly record?: ClearedOrderRecord;
    };

export interface BatchDecisionResponse {
  readonly status: 200 | 207;
  readonly results: readonly DecisionPatchResult[];
  readonly succeededIds: readonly string[];
  readonly failed: readonly {
    readonly rowId: string;
    readonly message: string;
    readonly serverRecord?: ClearedOrderRecord;
  }[];
}

export interface TelemetrySnapshot {
  readonly ingestedTotal: number;
  readonly droppedPerimeter: number;
  readonly settledTotal: number;
  readonly reviewTotal: number;
  readonly fallbackTotal: number;
  readonly p50LatencyMs: number;
  readonly p95LatencyMs: number;
  readonly breakerState: 'closed' | 'open' | 'halfOpen' | 'isolated';
  readonly faultMode: FaultModeKind;
  readonly scenario: TrafficScenarioKind;
  readonly minRiskParam: number;
  readonly countryParam: string;
  readonly statusCounts: Readonly<Record<string, number>>;
  readonly countryVolumeUsd: Readonly<Record<string, number>>;
  readonly dbTotalCount: number;
  readonly updatedAtMs: number;
}

export interface SseEnvelope {
  readonly kind: 'snapshot' | 'telemetry' | 'analytics';
  readonly rows?: readonly ClearedOrderRecord[];
  readonly telemetry?: TelemetrySnapshot;
  readonly timestampMs: number;
}

export interface AnalyticsCountryRow {
  readonly country: string;
  readonly orderCount: number;
  readonly totalUsdCents: number;
  readonly maxRisk: number;
}

export interface ControlPatchRequest {
  readonly minRisk?: number;
  readonly country?: string;
  readonly faultMode?: FaultModeKind;
  readonly breakerAction?: 'isolate' | 'close';
  readonly triggerScenario?: TrafficScenarioKind;
  readonly burstCount?: number;
}

export interface IngestResponse {
  readonly accepted: number;
  readonly rejected: number;
  readonly prioritized: number;
  readonly reasons: Readonly<Record<string, number>>;
}
