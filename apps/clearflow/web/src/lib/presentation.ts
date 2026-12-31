/**
 * Shared UI presentation helpers for ClearFlow (formatting, labels, status/risk styling).
 */

import type { OrderStatusKind, TriageDecisionKind } from '../../../shared/config.ts';

export const STATUS_LABELS: Readonly<Record<OrderStatusKind, string>> = Object.freeze({
  pending: 'Pending',
  review: 'Needs review',
  flagged: 'Flagged',
  approved: 'Approved',
  blocked: 'Blocked',
  settled: 'Settled',
});

export const EDITABLE_STATUS_OPTIONS: readonly OrderStatusKind[] = Object.freeze([
  'review',
  'flagged',
  'approved',
  'blocked',
]);

const USD_WHOLE = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

const USD_EXACT = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
});

/** Format integer cents as whole-dollar USD (e.g. $1,240). */
export function formatWholeUsd(cents: number): string {
  return USD_WHOLE.format(cents / 100);
}

/** Format integer cents as exact USD (e.g. $1,240.50). */
export function formatExactUsdFromCents(cents: number): string {
  return USD_EXACT.format(cents / 100);
}

/** Format a numeric dollar value as exact USD (e.g. $1,240.50). */
export function formatExactUsd(amountUsd: number): string {
  return USD_EXACT.format(amountUsd);
}

/** Convert internal merchant id (e.g. `m-acme`) into display label (`Acme`). */
export function formatMerchantName(merchantId: string): string {
  const raw = merchantId.replace(/^m-/, '');
  return raw.length > 0 ? raw.charAt(0).toUpperCase() + raw.slice(1) : merchantId;
}

/** Return semantic CSS token color for a normalized risk score (0..1). */
export function riskColor(score: number): string {
  if (score >= 0.72) return 'var(--cf-danger)';
  if (score >= 0.45) return 'var(--cf-warn)';
  return 'var(--cf-ok)';
}

/** Format a compact human label for a normalized risk score (e.g. `High · 84`). */
export function riskLabel(score: number): string {
  const pct = Math.round(score * 100);
  if (score >= 0.72) return `High · ${String(pct)}`;
  if (score >= 0.45) return `Med · ${String(pct)}`;
  return `Low · ${String(pct)}`;
}

/** Map order status to its semantic pill CSS class string. */
export function statusPillClass(status: OrderStatusKind): string {
  if (status === 'approved' || status === 'settled') return 'cf-pill cf-pill-ok';
  if (status === 'blocked') return 'cf-pill cf-pill-danger';
  if (status === 'flagged') return 'cf-pill cf-pill-warn';
  return 'cf-pill cf-pill-accent';
}

/** Derive the default operator decision paired with an order status change. */
export function defaultDecisionForStatus(status: OrderStatusKind): TriageDecisionKind {
  if (status === 'approved' || status === 'settled') return 'approve';
  if (status === 'blocked') return 'reject';
  if (status === 'flagged') return 'escalate';
  return 'hold';
}
