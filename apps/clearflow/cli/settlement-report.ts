/**
 * Shift Settlement Report CLI — the ONLY module in ClearFlow that opts into
 * @nodelinq/core/bridge and @nodelinq/async/bridge (zero prototype pollution in server/web).
 */

import '@nodelinq/core/bridge';
import '@nodelinq/async/bridge';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { openStorageRepo } from '../server/adapters/storage-repo.ts';
import { MERCHANT_FEE_BPS } from '../shared/config.ts';
import type { ClearedOrderRecord } from '../shared/contracts.ts';

export interface ShiftSettlementReport {
  readonly totalOrders: number;
  readonly statusCounts: ReadonlyMap<string, number>;
  readonly countryGrossUsd: ReadonlyMap<string, number>;
  readonly merchantSummaries: readonly {
    readonly merchantId: string;
    readonly feeBps: number;
    readonly orderCount: number;
    readonly totalUsd: number;
  }[];
  readonly packedAmountsInt32: Int32Array;
  readonly packedRisksFloat32: Float32Array;
  readonly ndjsonExport: string;
  readonly chunksCount: number;
}

/** Build an end-of-shift report using opt-in `.$` pipelines on core & Readable streams. */
export async function buildShiftSettlementReport(
  records: readonly ClearedOrderRecord[],
): Promise<ShiftSettlementReport> {
  const statusCounts = records.$.countBy((r) => r.status);
  const countryGrossUsd = records.$.aggregateBy(
    (r) => r.country,
    0,
    (acc, r) => Number((acc + r.usdCents / 100).toFixed(2)),
  );

  const merchantCatalog = Object.entries(MERCHANT_FEE_BPS).$.select(([merchantId, feeBps]) => ({
    merchantId,
    feeBps,
  })).$;

  const groupedByMerchant = records.$.groupBy((r) => r.merchantId).$;
  const merchantSummaries = merchantCatalog.$.leftJoin(
    Array.from(groupedByMerchant.entries()),
    (m) => m.merchantId,
    ([merchantId]) => merchantId,
    (m, entry) => {
      const list = entry ? entry[1] : [];
      return {
        merchantId: m.merchantId,
        feeBps: m.feeBps,
        orderCount: list.length,
        totalUsd: Number(list.$.sum((r) => r.usdCents / 100).toFixed(2)),
      };
    },
  ).$;

  const packedAmountsInt32 = records.$
    .select((r) => r.usdCents)
    .numeric('clamp')
    .to(Int32Array) as unknown as Int32Array;

  const packedRisksFloat32 = records.$
    .select((r) => r.riskScore)
    .to(Float32Array, { strictFloat: 'ignore' }) as unknown as Float32Array;

  const chunksCount = records.$.chunk(10).$.length;

  const stream = Readable.from(records);
  const ndjsonLines = await stream.$
    .select((raw) => {
      const r = raw as ClearedOrderRecord;
      return JSON.stringify({
        id: r.id,
        country: r.country,
        usd: Number((r.usdCents / 100).toFixed(2)),
        risk: r.riskScore,
        status: r.status,
      });
    })
    .to(Array);

  return {
    totalOrders: records.length,
    statusCounts,
    countryGrossUsd,
    merchantSummaries,
    packedAmountsInt32,
    packedRisksFloat32,
    ndjsonExport: ndjsonLines.join('\n'),
    chunksCount,
  };
}

async function runCli(): Promise<void> {
  const dbPath = process.env.CLEARFLOW_DB_PATH ?? ':memory:';
  const repo = openStorageRepo(dbPath);
  try {
    const records = await repo.hydrateTriageRecords(200);
    const report = await buildShiftSettlementReport(records);
    console.log(
      JSON.stringify(
        {
          totalOrders: report.totalOrders,
          chunksCount: report.chunksCount,
          statusCounts: Object.fromEntries(report.statusCounts),
          countryGrossUsd: Object.fromEntries(report.countryGrossUsd),
          merchantSummaries: report.merchantSummaries,
        },
        null,
        2,
      ),
    );
  } finally {
    repo.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void runCli();
}
