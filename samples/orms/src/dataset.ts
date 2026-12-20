/**
 * Deterministic, prefix-invariant 20-column dataset generator for `order_events`.
 * Combines `@faker-js/faker` v10 (per-row seed + fixed refDate) with stateless
 * `@snaplet/copycat` so row #1,500 is byte-identical across N = 2k, 20k, and 100k.
 */

import { createHash } from 'node:crypto';
import { faker } from '@faker-js/faker';
import { copycat } from '@snaplet/copycat';
import { BENCH_CONFIG, DOMAIN_VALUES } from './config.ts';
import type { DatasetProfile, OrderEventRow } from './contracts.ts';

faker.setDefaultRefDate(BENCH_CONFIG.refDateIso);

const BASE_TIME_MS = Date.parse(BENCH_CONFIG.refDateIso);
const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;
const SEVENTY_TWO_HOURS_MS = 72 * 60 * 60 * 1000;

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(items: readonly T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length)] as T;
}

/** Generate a single deterministic 20-column row identified solely by `id`. */
export function generateOrderEvent(
  id: number,
  profile: DatasetProfile = BENCH_CONFIG.defaultProfile,
  totalScaleHint = 20_000,
): OrderEventRow {
  const rng = mulberry32(BENCH_CONFIG.baseSeed + id * 2654435761);
  faker.seed(BENCH_CONFIG.baseSeed + id);

  // Zipf-skewed tenant distribution across 50 tenants.
  const tenantRaw = Math.pow(rng(), 2.1);
  const tenantId = 1 + Math.floor(tenantRaw * 50);
  const customerId = 1 + Math.floor(rng() * Math.max(100, Math.floor(totalScaleHint / 5)));

  const status = pick(DOMAIN_VALUES.statuses, rng);
  const channel = pick(DOMAIN_VALUES.channels, rng);
  const currency = pick(DOMAIN_VALUES.currencies, rng);
  const countryCode = pick(DOMAIN_VALUES.countries, rng);

  // Log-normal-like subtotal distribution in cents (500..250_000).
  const subtotalCents = Math.min(250_000, Math.max(500, Math.round(500 + Math.pow(rng(), 2.4) * 249_500)));
  const taxCents = Math.round(subtotalCents * (rng() * 0.2));
  const hasDiscount = rng() >= 0.6;
  const discountCents = hasDiscount ? Math.round(subtotalCents * (0.05 + rng() * 0.25)) : 0;
  const totalCents = subtotalCents + taxCents - discountCents;
  const itemCount = 1 + Math.floor(rng() * 25);

  const isAnomaly = rng() < 0.05;
  const riskScore = isAnomaly
    ? Number((0.85 + rng() * 0.15).toFixed(4))
    : Number((rng() * 0.85).toFixed(4));

  const isPriority = rng() < 0.15;
  const isArchived = rng() < 0.1;

  const isToastRow = profile === 'toast' && id % 4 === 0;
  const notes = rng() < 0.3
    ? null
    : isToastRow
      ? faker.lorem.paragraphs(8, ' ').slice(0, 2_400)
      : faker.lorem.sentences(2).slice(0, 220);

  const tagCount = 2 + Math.floor(rng() * 4);
  const tags: string[] = [];
  for (let i = 0; i < tagCount; i++) {
    tags.push(DOMAIN_VALUES.tags[(id + i * 3) % DOMAIN_VALUES.tags.length] as string);
  }

  const attrCount = isToastRow ? 14 : 3;
  const attributes: { key: string; value: string }[] = [];
  for (let i = 0; i < attrCount; i++) {
    attributes.push({
      key: `attr_${String(i)}`,
      value: isToastRow
        ? copycat.sentence(`oe:${String(id)}:attr:${String(i)}`, { minWords: 12, maxWords: 16 })
        : copycat.word(`oe:${String(id)}:attr:${String(i)}`),
    });
  }

  const createdMs = BASE_TIME_MS - Math.floor(rng() * ONE_YEAR_MS);
  const updatedMs = createdMs + Math.floor(rng() * SEVENTY_TWO_HOURS_MS);

  return {
    id,
    tenant_id: tenantId,
    customer_id: customerId,
    order_code: `ORD-2026-${String(id).padStart(7, '0')}`,
    status,
    channel,
    currency,
    country_code: countryCode,
    subtotal_cents: subtotalCents,
    tax_cents: taxCents,
    discount_cents: discountCents,
    total_cents: totalCents,
    item_count: itemCount,
    risk_score: riskScore,
    is_priority: isPriority,
    is_archived: isArchived,
    notes,
    metadata: {
      ip: copycat.ipv4(`oe:${String(id)}:ip`),
      userAgent: `NodeBenchAgent/${String(1 + (id % 5))}.0 (${countryCode})`,
      utmSource: pick(DOMAIN_VALUES.utmSources, rng),
      utmCampaign: copycat.word(`oe:${String(id)}:cmp`),
      tags,
      attributes,
    },
    created_at: new Date(createdMs),
    updated_at: new Date(updatedMs),
  };
}

/** Generate `count` consecutive deterministic rows lazily. */
export function* generateOrderEvents(
  count: number,
  profile: DatasetProfile = BENCH_CONFIG.defaultProfile,
): Generator<OrderEventRow> {
  for (let id = 1; id <= count; id++) {
    yield generateOrderEvent(id, profile);
  }
}

/** Compute a SHA-256 hex digest over the canonical JSON serialization of the first `count` rows. */
export function computeDatasetDigest(
  count: number,
  profile: DatasetProfile = BENCH_CONFIG.defaultProfile,
): string {
  const hash = createHash('sha256');
  for (const row of generateOrderEvents(count, profile)) {
    hash.update(JSON.stringify(row));
    hash.update('\n');
  }
  return hash.digest('hex');
}
