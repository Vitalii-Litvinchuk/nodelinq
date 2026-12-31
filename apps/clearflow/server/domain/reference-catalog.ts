/**
 * Immutable O(1) risk & pricing reference catalogs backed by @nodelinq/core/collections/frozen.
 */

import {
  createFrozenDictionary,
  createFrozenSet,
  type FrozenDictionary,
  type FrozenSet,
} from '@nodelinq/core/collections/frozen';
import {
  ALLOWED_CURRENCIES,
  FX_TO_USD,
  HIGH_RISK_BIN_PREFIXES,
  MERCHANT_FEE_BPS,
  SANCTIONED_COUNTRIES,
} from '../../shared/config.ts';

export interface ReferenceCatalog {
  readonly sanctionedCountries: FrozenSet<string>;
  readonly allowedCurrencies: FrozenSet<string>;
  readonly highRiskBins: FrozenSet<string>;
  readonly merchantFeeBps: FrozenDictionary<string, number>;
  readonly fxToUsd: FrozenDictionary<string, number>;
}

/** Freeze static lookup tables once at startup for allocation-free hot-path reads. */
export function createReferenceCatalog(): ReferenceCatalog {
  return {
    sanctionedCountries: createFrozenSet(SANCTIONED_COUNTRIES),
    allowedCurrencies: createFrozenSet(ALLOWED_CURRENCIES),
    highRiskBins: createFrozenSet(HIGH_RISK_BIN_PREFIXES),
    merchantFeeBps: createFrozenDictionary(Object.entries(MERCHANT_FEE_BPS)),
    fxToUsd: createFrozenDictionary(Object.entries(FX_TO_USD)),
  };
}
