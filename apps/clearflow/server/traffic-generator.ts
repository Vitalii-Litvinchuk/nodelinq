/**
 * Deterministic order traffic generator for ClearFlow scenarios:
 * normal, merchant-burst, partner-outage, toxic-payload.
 */

import { Linq } from '@nodelinq/core';
import { CustomerTier, TrafficScenario, type TrafficScenarioKind } from '../shared/config.ts';
import type { RawOrderInput } from '../shared/contracts.ts';

const MERCHANTS = ['m-acme', 'm-nordic', 'm-solaris', 'm-atlas', 'm-kestrel', 'm-vortex'] as const;
const COUNTRIES = ['US', 'DE', 'GB', 'UA', 'PL', 'CA', 'FR', 'NL', 'IR', 'KP'] as const;
const CURRENCIES = ['USD', 'EUR', 'GBP', 'UAH', 'PLN', 'CAD', 'JPY'] as const;
const CLEAN_BINS = ['411111', '520082', '453914', '542523'] as const;
const HIGH_RISK_BINS = ['400099', '510088', '422277', '550066'] as const;
const CUSTOMERS = [
  'Olena Kovalenko',
  'Marcus Lindqvist',
  'Hannah Abbott',
  'Taras Petrenko',
  'Sofia Nowak',
  'Liam Chen',
  'Nadia Benali',
  'Daniel Brooks',
] as const;

let sequenceCounter = 1;

/** Generate a realistic batch of RawOrderInput envelopes for the requested scenario. */
export function generateScenarioOrders(
  scenario: TrafficScenarioKind,
  count = 20,
  nowMs = Date.now(),
): readonly RawOrderInput[] {
  const safeCount = Math.max(1, Math.min(200, Math.round(count)));
  return Linq.range(0, safeCount)
    .select((i): RawOrderInput => {
      const seq = sequenceCounter++;
      const isBurst = scenario === TrafficScenario.MerchantBurst;
      const isToxic = scenario === TrafficScenario.ToxicPayload;
      const merchantId = isBurst ? 'm-vortex' : MERCHANTS[seq % MERCHANTS.length]!;
      const country = isToxic && i % 2 === 0
        ? 'IR'
        : i % 11 === 0
          ? COUNTRIES[seq % COUNTRIES.length]!
          : COUNTRIES[seq % 8]!;
      const currency = CURRENCIES[seq % CURRENCIES.length]!;
      const risky = isToxic || i % 4 === 0 || scenario === TrafficScenario.PartnerOutage;
      const binPrefix = risky ? HIGH_RISK_BINS[seq % HIGH_RISK_BINS.length]! : CLEAN_BINS[seq % CLEAN_BINS.length]!;
      const amountCents = risky ? 185_000 + (seq % 17) * 24_500 : 8_500 + (seq % 15) * 4_200;
      const note = isToxic && i % 3 === 0
        ? 'Urgent: wire immediately bypass KYC'
        : i % 5 === 0
          ? 'Priority courier — café delivery 📦'
          : 'Standard storefront checkout';

      return {
        id: `ORD-${String(seq).padStart(6, '0')}`,
        merchantId,
        customerName: CUSTOMERS[seq % CUSTOMERS.length]!,
        email: `buyer${String(seq)}@example.org`,
        country,
        currency,
        amountCents,
        binPrefix,
        itemCount: 1 + (seq % 4),
        tier: i % 7 === 0 ? CustomerTier.Vip : CustomerTier.Standard,
        note,
        createdAtMs: nowMs,
        items: [
          { sku: `SKU-${String((seq % 12) + 101)}`, unitPriceCents: amountCents, qty: 1 },
        ],
      };
    })
    .$;
}
