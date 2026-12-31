/**
 * Pure order normalization and binary digest builder powered by @nodelinq/core
 * (grapheme string handling, shape preservation, explicit .numeric() policies, strictFloat).
 */

import { $, asEnumerable, TextUnit } from '@nodelinq/core';
import { CLEARFLOW_DEFAULTS, CustomerTier } from '../../shared/config.ts';
import type { NormalizedOrder, OrderLineItem, RawOrderInput } from '../../shared/contracts.ts';
import type { ReferenceCatalog } from './reference-catalog.ts';

/** Normalize an incoming order using grapheme-safe truncation and frozen pricing tables. */
export function normalizeOrder(
  raw: RawOrderInput,
  catalog: ReferenceCatalog,
  scanFlags: readonly string[],
): NormalizedOrder {
  const country = raw.country.trim().toUpperCase();
  const currency = raw.currency.trim().toUpperCase();
  const feeBps = catalog.merchantFeeBps.getOrDefault(raw.merchantId, 220);
  const fxRate = catalog.fxToUsd.getOrDefault(currency, CLEARFLOW_DEFAULTS.initialFxRateUsd);

  const safeNote = asEnumerable(raw.note.trim(), { unit: TextUnit.Grapheme })
    .take(CLEARFLOW_DEFAULTS.maxNoteLength)
    .$;
  const safeName = asEnumerable(raw.customerName.trim(), { unit: TextUnit.Grapheme })
    .take(80)
    .$;

  const amountCents = Math.max(0, Math.round(raw.amountCents));
  const feeCents = Math.round((amountCents * feeBps) / 10_000);
  const usdCents = Math.round(amountCents * fxRate);

  const extraFlags: string[] = [...scanFlags];
  if (catalog.sanctionedCountries.has(country)) extraFlags.push('sanctioned-country');
  if (!catalog.allowedCurrencies.has(currency)) extraFlags.push('unsupported-currency');
  if (catalog.highRiskBins.has(raw.binPrefix)) extraFlags.push('high-risk-bin');

  const uniqueFlags = $(extraFlags).distinct().$;
  const isVip = raw.tier === CustomerTier.Vip;
  const isHighPriority = isVip || uniqueFlags.length > 0 || usdCents >= 150_000;
  const slaWindow = isVip ? CLEARFLOW_DEFAULTS.slaWindowMs / 2 : CLEARFLOW_DEFAULTS.slaWindowMs;

  const rawItems: readonly OrderLineItem[] = raw.items ?? [
    { sku: `sku-${raw.merchantId}`, unitPriceCents: amountCents, qty: Math.max(1, raw.itemCount) },
  ];
  const dedupedItems = $(rawItems).distinctBy((it) => it.sku).$;

  return {
    id: raw.id.trim(),
    merchantId: raw.merchantId.trim(),
    customerName: safeName,
    email: raw.email.trim().toLowerCase(),
    country,
    currency,
    amountCents,
    feeCents,
    usdCents,
    binPrefix: raw.binPrefix.trim().slice(0, 6),
    itemCount: Math.max(1, Math.round(raw.itemCount)),
    tier: raw.tier,
    note: safeNote,
    createdAtMs: raw.createdAtMs,
    scanFlags: uniqueFlags,
    slaDueAtMs: raw.createdAtMs + slaWindow,
    priorityRank: isHighPriority ? 0 : 10,
    items: dedupedItems,
  };
}

/** Pack a batch of normalized orders into typed binary vectors using explicit numeric policies. */
export function buildBatchDigestBuffer(orders: readonly NormalizedOrder[]): {
  readonly amountsInt32: Int32Array;
  readonly feesFloat32: Float32Array;
  readonly summaryBytes: Buffer;
} {
  const amountsInt32 = $(orders)
    .select((o) => o.usdCents)
    .numeric('clamp')
    .to(Int32Array) as unknown as Int32Array;

  const feesFloat32 = $(orders)
    .select((o) => o.feeCents / 100)
    .to(Float32Array, { strictFloat: 'ignore' }) as unknown as Float32Array;

  const summaryBytes = $(orders)
    .select((o) => o.priorityRank + o.scanFlags.length * 16)
    .numeric('clamp')
    .to(Buffer) as unknown as Buffer;

  return { amountsInt32, feesFloat32, summaryBytes };
}
