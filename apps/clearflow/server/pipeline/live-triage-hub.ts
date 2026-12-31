/**
 * Reactive incremental triage hub powered by @nodelinq/live + @nodelinq/live/channels-bridge:
 * - fromChannelReader burst-drains scored orders into LiveCollection.batch()
 * - B-Tree Top-50 live view with explicit LiveParam filters (minRisk, country)
 * - LiveGroupedViews for countBy(status) and aggregateBy(country)
 */

import { createLiveCollection, createLiveParam } from '@nodelinq/live';
import {
  fromChannelReader,
  type ChannelBridgeHandle,
  type ReadableChannelLike,
} from '@nodelinq/live/channels-bridge';
import { CLEARFLOW_DEFAULTS } from '../../shared/config.ts';
import type { ClearedOrderRecord } from '../../shared/contracts.ts';

export interface LiveTriageHub {
  attachChannel(reader: ReadableChannelLike<ClearedOrderRecord>, signal?: AbortSignal): void;
  upsertMany(records: readonly ClearedOrderRecord[]): void;
  upsertOne(record: ClearedOrderRecord): void;
  removeOne(id: string): void;
  setMinRisk(minRisk: number): void;
  setCountry(country: string): void;
  getMinRisk(): number;
  getCountry(): string;
  getTopSnapshot(): readonly ClearedOrderRecord[];
  getStatusCounts(): Readonly<Record<string, number>>;
  getCountryVolumeUsd(): Readonly<Record<string, number>>;
  subscribeTop(listener: (rows: readonly ClearedOrderRecord[]) => void): () => void;
  changes(signal?: AbortSignal): AsyncIterable<readonly ClearedOrderRecord[]>;
  dispose(): void;
}

/** Build the incremental B-Tree LiveCollection triage hub with Top-K suppression. */
export function createLiveTriageHub(initialMinRisk: number = CLEARFLOW_DEFAULTS.reviewRiskThreshold): LiveTriageHub {
  const collection = createLiveCollection<ClearedOrderRecord, string>((r) => r.id);
  const minRiskParam = createLiveParam<number>(initialMinRisk);
  const countryParam = createLiveParam<string>('ALL');

  const topView = collection
    .live()
    .withParam('minRisk', minRiskParam)
    .withParam('country', countryParam)
    .where((r, p) => {
      if (r.riskScore < p.minRisk) return false;
      if (p.country !== 'ALL' && r.country !== p.country) return false;
      return true;
    })
    .orderByDescending((r) => r.riskScore)
    .take(CLEARFLOW_DEFAULTS.topKTriageLimit)
    .build();

  const statusCountsView = collection
    .live()
    .countBy((r) => r.status);

  const countryVolumeView = collection
    .live()
    .aggregateBy(
      (r) => r.country,
      0,
      (acc, r) => Number((acc + r.usdCents / 100).toFixed(2)),
    );

  let bridgeHandle: ChannelBridgeHandle | null = null;

  return {
    attachChannel(reader: ReadableChannelLike<ClearedOrderRecord>, signal?: AbortSignal): void {
      bridgeHandle?.dispose();
      bridgeHandle = fromChannelReader(reader, collection, {
        coalesceMs: 16,
        ...(signal ? { signal } : {}),
      });
    },
    upsertMany(records: readonly ClearedOrderRecord[]): void {
      if (records.length === 0) return;
      collection.batch(() => {
        collection.setMany(records);
      });
    },
    upsertOne(record: ClearedOrderRecord): void {
      collection.set(record);
    },
    removeOne(id: string): void {
      collection.delete(id);
    },
    setMinRisk(minRisk: number): void {
      const clamped = Math.min(1, Math.max(0, Number.isFinite(minRisk) ? minRisk : 0));
      minRiskParam.set(clamped);
    },
    setCountry(country: string): void {
      countryParam.set((country.trim().toUpperCase() || 'ALL'));
    },
    getMinRisk: () => minRiskParam.get(),
    getCountry: () => countryParam.get(),
    getTopSnapshot: () => topView.snapshot(),
    getStatusCounts(): Readonly<Record<string, number>> {
      const out: Record<string, number> = {};
      for (const [k, v] of statusCountsView.snapshot().entries()) {
        out[k] = v;
      }
      return out;
    },
    getCountryVolumeUsd(): Readonly<Record<string, number>> {
      const out: Record<string, number> = {};
      for (const [k, v] of countryVolumeView.snapshot().entries()) {
        out[k] = v;
      }
      return out;
    },
    subscribeTop: (listener) => topView.subscribe(listener),
    changes: (signal) => topView.changes(signal),
    dispose(): void {
      bridgeHandle?.dispose();
      bridgeHandle = null;
      topView.dispose();
      statusCountsView.dispose();
      countryVolumeView.dispose();
    },
  };
}
