/**
 * Deterministic commerce dataset generator (zero network calls, reproducible).
 */

export type OrderStatus = 'paid' | 'pending' | 'refunded' | 'cancelled';

export interface OrderRecord {
  readonly id: number;
  readonly code: string;
  readonly country_code: string;
  readonly category: string;
  readonly status: OrderStatus;
  readonly total_cents: number;
  readonly risk_score: number;
  readonly is_archived: number;
  readonly created_at: string;
}

const COUNTRIES = ['UA', 'PL', 'DE', 'US', 'GB', 'FR', 'NL', 'SE', 'NO', 'CA'] as const;
const CATEGORIES = ['electronics', 'home', 'apparel', 'books', 'sports', 'tools'] as const;
const STATUSES: readonly OrderStatus[] = ['paid', 'paid', 'paid', 'pending', 'pending', 'refunded', 'cancelled'];

export const DEFAULT_ROW_COUNT = 5_000;

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Generate N deterministic commerce order rows for all showcase tabs. */
export function generateOrders(count: number = DEFAULT_ROW_COUNT, seed: number = 20261224): OrderRecord[] {
  const rng = mulberry32(seed);
  const baseTime = Date.UTC(2026, 0, 1);
  const rows: OrderRecord[] = [];
  for (let i = 1; i <= count; i++) {
    const country = COUNTRIES[Math.floor(rng() * COUNTRIES.length)]!;
    const category = CATEGORIES[Math.floor(rng() * CATEGORIES.length)]!;
    const status = STATUSES[Math.floor(rng() * STATUSES.length)]!;
    const totalCents = 500 + Math.floor(rng() * 199_500);
    const riskScore = Math.round(rng() * 10_000) / 10_000;
    const isArchived = rng() < 0.08 ? 1 : 0;
    const dayOffset = Math.floor(rng() * 350);
    const createdAt = new Date(baseTime + dayOffset * 86_400_000).toISOString().slice(0, 10);
    rows.push({
      id: i,
      code: `ORD-2026-${String(i).padStart(6, '0')}`,
      country_code: country,
      category,
      status,
      total_cents: totalCents,
      risk_score: riskScore,
      is_archived: isArchived,
      created_at: createdAt,
    });
  }
  return rows;
}

/** Format cents as USD-style currency string. */
export function formatUsd(cents: number): string {
  return `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
