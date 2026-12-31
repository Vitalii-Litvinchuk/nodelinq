/**
 * Shared configuration, erasableSyntaxOnly closed-set enums, and defaults for ClearFlow.
 */

export const OrderStatus = {
  Pending: 'pending',
  Approved: 'approved',
  Review: 'review',
  Flagged: 'flagged',
  Blocked: 'blocked',
  Settled: 'settled',
} as const;
export type OrderStatusKind = (typeof OrderStatus)[keyof typeof OrderStatus];

export const TriageDecision = {
  Approve: 'approve',
  Reject: 'reject',
  Escalate: 'escalate',
  Hold: 'hold',
} as const;
export type TriageDecisionKind = (typeof TriageDecision)[keyof typeof TriageDecision];

export const FaultMode = {
  Healthy: 'healthy',
  Slow: 'slow',
  Flaky503: 'flaky-503',
  RateLimited429: 'rate-limited-429',
} as const;
export type FaultModeKind = (typeof FaultMode)[keyof typeof FaultMode];

export const TrafficScenario = {
  Normal: 'normal',
  MerchantBurst: 'merchant-burst',
  PartnerOutage: 'partner-outage',
  ToxicPayload: 'toxic-payload',
} as const;
export type TrafficScenarioKind = (typeof TrafficScenario)[keyof typeof TrafficScenario];

export const CustomerTier = {
  Standard: 'standard',
  Vip: 'vip',
} as const;
export type CustomerTierKind = (typeof CustomerTier)[keyof typeof CustomerTier];

export const AuthVerdict = {
  Authorized: 'authorized',
  Declined: 'declined',
} as const;
export type AuthVerdictKind = (typeof AuthVerdict)[keyof typeof AuthVerdict];

export const ExecutionSource = {
  Partner: 'partner',
  LocalFallback: 'local-fallback',
} as const;
export type ExecutionSourceKind = (typeof ExecutionSource)[keyof typeof ExecutionSource];

export const ScanVerdict = {
  Clean: 'clean',
  Blocked: 'blocked',
} as const;
export type ScanVerdictKind = (typeof ScanVerdict)[keyof typeof ScanVerdict];

export const SimdStatus = {
  Active: 'active',
  ScalarFallback: 'scalar-fallback',
} as const;
export type SimdStatusKind = (typeof SimdStatus)[keyof typeof SimdStatus];

export const WorkerExecutionMode = {
  WorkerThreads: 'worker-threads',
  Inline: 'inline',
} as const;
export type WorkerExecutionModeKind = (typeof WorkerExecutionMode)[keyof typeof WorkerExecutionMode];

export const SeedMode = {
  SeedInitial: 'seed-initial',
  Empty: 'empty',
} as const;
export type SeedModeKind = (typeof SeedMode)[keyof typeof SeedMode];

export const IngestMode = {
  Single: 'single',
  Bulk: 'bulk',
} as const;
export type IngestModeKind = (typeof IngestMode)[keyof typeof IngestMode];

export const EnqueueStatus = {
  Accepted: 'accepted',
  Rejected: 'rejected',
} as const;
export type EnqueueStatusKind = (typeof EnqueueStatus)[keyof typeof EnqueueStatus];

export const OutcomeStatus = {
  Ok: 'ok',
  Failed: 'failed',
} as const;
export type OutcomeStatusKind = (typeof OutcomeStatus)[keyof typeof OutcomeStatus];

export const RequestPhase = {
  Idle: 'idle',
  Busy: 'busy',
} as const;
export type RequestPhaseKind = (typeof RequestPhase)[keyof typeof RequestPhase];

export const HistoryAvailability = {
  Available: 'available',
  Unavailable: 'unavailable',
} as const;
export type HistoryAvailabilityKind = (typeof HistoryAvailability)[keyof typeof HistoryAvailability];

export const RebalanceAdvice = {
  Required: 'required',
  NotNeeded: 'not-needed',
} as const;
export type RebalanceAdviceKind = (typeof RebalanceAdvice)[keyof typeof RebalanceAdvice];

export const StaticServeResult = {
  Served: 'served',
  NotFound: 'not-found',
} as const;
export type StaticServeResultKind = (typeof StaticServeResult)[keyof typeof StaticServeResult];

export const CLEARFLOW_DEFAULTS = Object.freeze({
  serverHost: '127.0.0.1',
  serverPort: 4310,
  orderChannelCapacity: 256,
  telemetryChannelCapacity: 128,
  telemetryWindowSize: 1024,
  batchFlushSize: 25,
  batchFlushIntervalMs: 500,
  heartbeatIntervalMs: 500,
  slaWindowMs: 60_000,
  topKTriageLimit: 50,
  reviewRiskThreshold: 0.45,
  flagRiskThreshold: 0.72,
  globalTokenLimit: 200,
  globalTokensPerPeriod: 50,
  globalReplenishMs: 1000,
  merchantWindowLimit: 60,
  merchantWindowMs: 10_000,
  merchantWindowSegments: 5,
  partnerConcurrencyLimit: 12,
  bulkImportWindowLimit: 20,
  bulkImportWindowMs: 60_000,
  partnerTimeoutMs: 1200,
  partnerRetryAttempts: 2,
  partnerHedgeDelayMs: 250,
  workerParallelThreshold: 128,
  workerBatchParallelism: 2,
  initialFxRateUsd: 1.0,
  maxNoteLength: 240,
});

export const SANCTIONED_COUNTRIES = Object.freeze(['KP', 'IR', 'SY', 'CU'] as const);
export const ALLOWED_CURRENCIES = Object.freeze(['USD', 'EUR', 'GBP', 'UAH', 'PLN', 'CAD', 'JPY'] as const);
export const HIGH_RISK_BIN_PREFIXES = Object.freeze(['400099', '510088', '422277', '550066'] as const);
export const BLOCKED_NOTE_TERMS = Object.freeze([
  'drop table',
  'wire immediately',
  'bypass kyc',
  'stolen card',
  'chargeback test',
  'ssn:',
] as const);
export const TOXIC_BYTE_MARKERS = Object.freeze([0x00, 0x0b, 0x0c, 0x1b, 0xff] as const);

export const MERCHANT_FEE_BPS = Object.freeze({
  'm-acme': 190,
  'm-nordic': 165,
  'm-solaris': 210,
  'm-atlas': 240,
  'm-kestrel': 175,
  'm-vortex': 285,
} as const);

export const FX_TO_USD = Object.freeze({
  USD: 1.0,
  EUR: 1.09,
  GBP: 1.27,
  UAH: 0.024,
  PLN: 0.25,
  CAD: 0.73,
  JPY: 0.0065,
} as const);
