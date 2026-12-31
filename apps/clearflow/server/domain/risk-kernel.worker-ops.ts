/**
 * Pure static ESM worker exports for @nodelinq/parallel (whereModule/selectModule/aggregateModule)
 * and @nodelinq/parallel/dataflow-workers (createWorkerTransformBlock / createWorkerActionBlock).
 * Zero closures, zero eval(), zero Node-only side effects.
 */

import { AuthVerdict, CustomerTier, ExecutionSource, type ExecutionSourceKind } from '../../shared/config.ts';
import type { NormalizedOrder, PartnerAuthResult } from '../../shared/contracts.ts';

export interface ScoringTaskInput {
  readonly order: NormalizedOrder;
  readonly auth: PartnerAuthResult;
}

export interface ScoringTaskOutput {
  readonly orderId: string;
  readonly riskScore: number;
  readonly marginScore: number;
  readonly authCode: string;
  readonly executionSource: ExecutionSourceKind;
  readonly status: 'approved' | 'review' | 'flagged' | 'blocked';
  readonly decision: 'approve' | 'reject' | 'escalate' | 'hold';
}

/** Predicate for @nodelinq/parallel whereModule(). */
export function isHighAmount(amountUsd: number, env: Readonly<{ minUsd: number }>): boolean {
  return amountUsd >= env.minUsd;
}

/** Mapper for @nodelinq/parallel selectModule(). */
export function computeWeightedRisk(
  amountUsd: number,
  env: Readonly<{ weight: number; bias: number }>,
): number {
  const normalized = Math.min(1, Math.max(0, Math.log1p(Math.max(0, amountUsd)) / 12));
  return Math.min(1, Number((normalized * env.weight + env.bias).toFixed(4)));
}

/** Seed factory for @nodelinq/parallel aggregateModule(). */
export function riskSeed(): number {
  return 0;
}

/** Local reducer for @nodelinq/parallel aggregateModule(). */
export function riskAccumulate(acc: number, value: number): number {
  return acc + value;
}

/** Worker transform computing deterministic fraud risk & margin scores. */
export function scoreOrderInWorker(input: ScoringTaskInput): ScoringTaskOutput {
  const { order, auth } = input;
  const amountFactor = Math.min(0.42, (order.usdCents / 100) / 10_000);
  const flagFactor = Math.min(0.48, order.scanFlags.length * 0.22);
  const binFactor = auth.binRiskScore * 0.35;
  const fallbackActive = auth.executionSource === ExecutionSource.LocalFallback;
  const fallbackFactor = fallbackActive ? 0.14 : 0;
  const vipDiscount = order.tier === CustomerTier.Vip ? -0.08 : 0;

  const rawRisk = amountFactor + flagFactor + binFactor + fallbackFactor + vipDiscount;
  const riskScore = Math.min(1, Math.max(0.01, Number(rawRisk.toFixed(4))));
  const marginRatio = order.amountCents > 0 ? order.feeCents / order.amountCents : 0;
  const marginScore = Number((marginRatio * 100 * (1 - riskScore * 0.4)).toFixed(3));

  const hasSanction = order.scanFlags.includes('sanctioned-country') || order.scanFlags.includes('blocked-term');
  let status: ScoringTaskOutput['status'] = 'approved';
  let decision: ScoringTaskOutput['decision'] = 'approve';

  if (hasSanction || auth.authVerdict !== AuthVerdict.Authorized) {
    status = 'blocked';
    decision = 'reject';
  } else if (riskScore >= 0.72) {
    status = 'flagged';
    decision = 'escalate';
  } else if (riskScore >= 0.45 || fallbackActive) {
    status = 'review';
    decision = 'hold';
  }

  return {
    orderId: order.id,
    riskScore,
    marginScore,
    authCode: auth.authCode,
    executionSource: auth.executionSource,
    status,
    decision,
  };
}

/** Lightweight checksum action executed inside worker_threads for audit trails. */
export function auditBinaryChecksum(payload: ScoringTaskOutput): number {
  let hash = 2166136261;
  const str = `${payload.orderId}:${String(payload.riskScore)}:${payload.status}`;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
