/**
 * ClearFlow HTTP + SSE server uniting every @nodelinq/* subsystem into one
 * sequential real-time order clearing & fraud triage loop.
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { async$ } from '@nodelinq/async';
import { createPeriodicTimer } from '@nodelinq/async/timers';
import { getSystemTimeProvider, type TimeProviderLike } from '@nodelinq/core/time';
import { disposeWorkerPool } from '@nodelinq/parallel';
import {
  CLEARFLOW_DEFAULTS,
  EnqueueStatus,
  FaultMode,
  IngestMode,
  ScanVerdict,
  SeedMode,
  StaticServeResult,
  TrafficScenario,
  WorkerExecutionMode,
  type FaultModeKind,
  type IngestModeKind,
  type SeedModeKind,
  type StaticServeResultKind,
  type TrafficScenarioKind,
  type WorkerExecutionModeKind,
} from '../shared/config.ts';
import type {
  ControlPatchRequest,
  DecisionPatchRequest,
  IngestResponse,
  RawOrderInput,
  SseEnvelope,
  TelemetrySnapshot,
} from '../shared/contracts.ts';
import { createPartnerClient } from './adapters/partner-client.ts';
import { startPartnerSimulator } from './adapters/partner-simulator.ts';
import { createPerimeterLimiter } from './adapters/perimeter-limiter.ts';
import { createSseBroker } from './adapters/sse-broker.ts';
import { openStorageRepo } from './adapters/storage-repo.ts';
import { normalizeOrder } from './domain/order-normalizer.ts';
import { createPayloadScanner } from './domain/payload-scanner.ts';
import { createReferenceCatalog } from './domain/reference-catalog.ts';
import { createSlaScheduler } from './domain/sla-scheduler.ts';
import { createTelemetryWindow } from './domain/telemetry-window.ts';
import { createClearingMesh } from './pipeline/clearing-mesh.ts';
import { commitDecisionBatch } from './pipeline/decision-committer.ts';
import { createLiveTriageHub } from './pipeline/live-triage-hub.ts';
import { generateScenarioOrders } from './traffic-generator.ts';

const WEB_DIST_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'web', 'dist');

const MIME_TYPES: Readonly<Record<string, string>> = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
});

export interface ClearFlowServerOptions {
  readonly port?: number;
  readonly host?: string;
  readonly dbPath?: string;
  readonly timeProvider?: TimeProviderLike;
  readonly workerMode?: WorkerExecutionModeKind;
  readonly seedMode?: SeedModeKind;
}

export interface ClearFlowServer {
  readonly baseUrl: string;
  readonly partnerUrl: string;
  ingestRaw(orders: readonly RawOrderInput[], mode?: IngestModeKind): IngestResponse;
  close(): Promise<void>;
}

async function readRawBody(req: http.IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of async$(req).$) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string));
  }
  return Buffer.concat(chunks);
}

function parseIngestPayload(text: string): RawOrderInput[] {
  const trimmed = text.trim();
  if (trimmed.startsWith('[')) {
    return JSON.parse(trimmed) as RawOrderInput[];
  }
  if (!trimmed.includes('\n')) {
    return [JSON.parse(trimmed) as RawOrderInput];
  }
  const out: RawOrderInput[] = [];
  for (const line of trimmed.split(/\r?\n/)) {
    if (line.length > 0) {
      out.push(JSON.parse(line) as RawOrderInput);
    }
  }
  return out;
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'content-type',
  });
  res.end(JSON.stringify(payload));
}

function tryServeStatic(pathname: string, res: http.ServerResponse): StaticServeResultKind {
  if (!existsSync(WEB_DIST_DIR)) return StaticServeResult.NotFound;
  const targetRel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const resolved = path.resolve(WEB_DIST_DIR, targetRel);
  const insideDist = resolved.startsWith(WEB_DIST_DIR + path.sep);
  const isFile = insideDist && existsSync(resolved) && statSync(resolved).isFile();
  if (!isFile) {
    const fallbackIndex = path.join(WEB_DIST_DIR, 'index.html');
    if (!pathname.startsWith('/api/') && existsSync(fallbackIndex) && statSync(fallbackIndex).isFile()) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(readFileSync(fallbackIndex));
      return StaticServeResult.Served;
    }
    return StaticServeResult.NotFound;
  }
  const ext = path.extname(resolved);
  res.writeHead(200, { 'content-type': MIME_TYPES[ext] ?? 'application/octet-stream' });
  res.end(readFileSync(resolved));
  return StaticServeResult.Served;
}

/** Start the full-stack ClearFlow server + Partner Gateway simulator. */
export async function startClearFlowServer(options: ClearFlowServerOptions = {}): Promise<ClearFlowServer> {
  const clock = options.timeProvider ?? getSystemTimeProvider();
  const catalog = createReferenceCatalog();
  const scanner = await createPayloadScanner();
  const slaScheduler = createSlaScheduler();
  const telemetryWindow = createTelemetryWindow(CLEARFLOW_DEFAULTS.telemetryWindowSize);
  const limiter = createPerimeterLimiter({ timeProvider: clock });
  const partnerSim = await startPartnerSimulator(FaultMode.Healthy);
  const repo = openStorageRepo(options.dbPath ?? ':memory:');
  const hub = createLiveTriageHub(CLEARFLOW_DEFAULTS.reviewRiskThreshold);
  const sse = createSseBroker();

  let droppedPerimeter = 0;
  let fallbackTotal = 0;
  let currentScenario: TrafficScenarioKind = TrafficScenario.Normal;

  const partnerClient = createPartnerClient({
    baseUrl: partnerSim.baseUrl,
    limiter: limiter.partnerConcurrency,
    timeProvider: clock,
    onFallbackUsed: () => {
      fallbackTotal++;
    },
  });

  const mesh = createClearingMesh({
    partnerClient,
    slaScheduler,
    telemetryWindow,
    timeProvider: clock,
    workerMode: options.workerMode ?? WorkerExecutionMode.WorkerThreads,
    onPersistBatch: (batch) => {
      repo.upsertBatch(batch);
    },
  });

  // Hydrate existing triage items from DB via @nodelinq/async asyncFromBatches()
  const hydrated = await repo.hydrateTriageRecords(100);
  if (hydrated.length > 0) {
    hub.upsertMany(hydrated);
  }

  // Stream scored risk records from Dataflow mesh channel into LiveCollection B-Tree
  const lifecycleAbort = new AbortController();
  hub.attachChannel(mesh.triageReader, lifecycleAbort.signal);

  const buildTelemetry = (): TelemetrySnapshot => {
    const latency = telemetryWindow.snapshot();
    const counters = mesh.getCounters();
    return {
      ingestedTotal: counters.ingested,
      droppedPerimeter,
      settledTotal: counters.settled,
      reviewTotal: counters.review,
      fallbackTotal,
      p50LatencyMs: latency.p50Ms,
      p95LatencyMs: latency.p95Ms,
      breakerState: partnerClient.getBreakerState(),
      faultMode: partnerSim.getFaultMode(),
      scenario: currentScenario,
      minRiskParam: hub.getMinRisk(),
      countryParam: hub.getCountry(),
      statusCounts: hub.getStatusCounts(),
      countryVolumeUsd: hub.getCountryVolumeUsd(),
      dbTotalCount: repo.countTotal(),
      updatedAtMs: clock.getUtcNow(),
    };
  };

  const unsubscribeTop = hub.subscribeTop((rows) => {
    const envelope: SseEnvelope = {
      kind: 'snapshot',
      rows,
      telemetry: buildTelemetry(),
      timestampMs: clock.getUtcNow(),
    };
    sse.broadcast(envelope);
  });

  const heartbeatTimer = createPeriodicTimer(CLEARFLOW_DEFAULTS.heartbeatIntervalMs, {
    timeProvider: clock,
    unref: true,
  });
  const heartbeatLoop = (async (): Promise<void> => {
    while (await heartbeatTimer.waitForNextTickAsync(lifecycleAbort.signal)) {
      if (sse.clientCount > 0) {
        sse.broadcast({
          kind: 'telemetry',
          telemetry: buildTelemetry(),
          timestampMs: clock.getUtcNow(),
        });
      }
    }
  })();

  function ingestRaw(orders: readonly RawOrderInput[], mode: IngestModeKind = IngestMode.Single): IngestResponse {
    let accepted = 0;
    let rejected = 0;
    let prioritized = 0;
    const reasons: Record<string, number> = {};
    const bump = (key: string): void => {
      reasons[key] = (reasons[key] ?? 0) + 1;
    };

    if (mode === IngestMode.Bulk) {
      const bulkLease = limiter.tryAcquireBulkImport();
      if (bulkLease.kind === 'rejected') {
        droppedPerimeter += orders.length;
        bump(bulkLease.reason);
        return { accepted: 0, rejected: orders.length, prioritized: 0, reasons };
      }
      bulkLease.lease.dispose();
    }

    for (const raw of orders) {
      const permit = limiter.tryAcquireOrder(raw.merchantId);
      if (permit.kind === 'rejected') {
        rejected++;
        droppedPerimeter++;
        bump(permit.reason);
        continue;
      }
      const textFlags = scanner.scanTextFields(raw.customerName, raw.note);
      const normalized = normalizeOrder(raw, catalog, textFlags);
      const enqueued = mesh.ingest(normalized);
      permit.lease.dispose();
      if (enqueued === EnqueueStatus.Rejected) {
        rejected++;
        droppedPerimeter++;
        bump('backpressure');
        continue;
      }
      accepted++;
      if (normalized.priorityRank === 0) prioritized++;
    }

    return { accepted, rejected, prioritized, reasons };
  }

  const server = http.createServer((req, res) => {
    void (async () => {
      if (req.method === 'OPTIONS') {
        sendJson(res, 204, {});
        return;
      }
      const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
      const pathname = reqUrl.pathname;

      try {
        if (req.method === 'GET' && pathname === '/api/health') {
          sendJson(res, 200, {
            status: 'healthy',
            simdStatus: scanner.simdStatus,
            dbDialect: repo.dialect,
            telemetry: buildTelemetry(),
          });
          return;
        }

        if (req.method === 'GET' && pathname === '/api/stream') {
          const initial: SseEnvelope = {
            kind: 'snapshot',
            rows: hub.getTopSnapshot(),
            telemetry: buildTelemetry(),
            timestampMs: clock.getUtcNow(),
          };
          sse.attach(req, res, initial);
          return;
        }

        if (req.method === 'GET' && pathname === '/api/orders') {
          const minRiskParam = reqUrl.searchParams.get('minRisk');
          const minRisk = minRiskParam !== null ? Number(minRiskParam) : 0;
          const limitParam = reqUrl.searchParams.get('limit');
          const limit = limitParam !== null ? Math.min(500, Math.max(1, Math.round(Number(limitParam) || 200))) : 200;
          const rows = await repo.queryHighRiskViaKysely(Number.isFinite(minRisk) ? minRisk : 0, limit);
          sendJson(res, 200, { rows, telemetry: buildTelemetry() });
          return;
        }

        if (req.method === 'GET' && pathname === '/api/analytics') {
          const countries = await repo.queryCountryAnalyticsViaDrizzle();
          const sqlPreview = repo.inspectCompiledSql(hub.getMinRisk(), hub.getCountry());
          sendJson(res, 200, { countries, sqlPreview, telemetry: buildTelemetry() });
          return;
        }

        if (req.method === 'POST' && pathname === '/api/ingest') {
          const rawBytes = await readRawBody(req);
          const scanResult = scanner.scanRawBytes(rawBytes);
          if (scanResult.verdict === ScanVerdict.Blocked) {
            droppedPerimeter++;
            sendJson(res, 400, {
              accepted: 0,
              rejected: 1,
              prioritized: 0,
              reasons: { [scanResult.flags[0] ?? 'toxic-byte']: 1 },
            });
            return;
          }
          const text = rawBytes.toString('utf8');
          const parsed = parseIngestPayload(text);
          const mode: IngestModeKind = parsed.length >= 10 ? IngestMode.Bulk : IngestMode.Single;
          const result = ingestRaw(parsed, mode);
          sendJson(res, result.accepted > 0 ? 202 : 429, result);
          return;
        }

        if (req.method === 'POST' && pathname === '/api/decisions') {
          const rawBytes = await readRawBody(req);
          const body = JSON.parse(rawBytes.toString('utf8')) as { readonly patches?: readonly DecisionPatchRequest[] };
          const patches = Array.isArray(body.patches) ? body.patches : [];
          mesh.flushNow();
          const report = commitDecisionBatch(patches, {
            repo,
            hub,
            onSettled: (rec) => mesh.submitSettlement(rec),
            nowMs: () => clock.getUtcNow(),
          });
          sendJson(res, report.status, report);
          return;
        }

        if (req.method === 'POST' && pathname === '/api/reorder') {
          const rawBytes = await readRawBody(req);
          const body = JSON.parse(rawBytes.toString('utf8')) as { readonly id?: string; readonly nextRank?: string };
          if (!body.id || !body.nextRank) {
            sendJson(res, 400, { error: 'id and nextRank are required.' });
            return;
          }
          const updated = repo.updateRank(body.id, body.nextRank, clock.getUtcNow());
          if (!updated) {
            sendJson(res, 404, { error: `Order ${body.id} not found.` });
            return;
          }
          hub.upsertOne(updated);
          sendJson(res, 200, { record: updated });
          return;
        }

        if (req.method === 'POST' && pathname === '/api/controls') {
          const rawBytes = await readRawBody(req);
          const ctrl = JSON.parse(rawBytes.toString('utf8')) as ControlPatchRequest;
          if (typeof ctrl.minRisk === 'number') hub.setMinRisk(ctrl.minRisk);
          if (typeof ctrl.country === 'string') hub.setCountry(ctrl.country);
          if (ctrl.faultMode) partnerSim.setFaultMode(ctrl.faultMode as FaultModeKind);
          if (ctrl.breakerAction === 'isolate') partnerClient.isolateBreaker();
          if (ctrl.breakerAction === 'close') partnerClient.closeBreaker();
          if (ctrl.triggerScenario) {
            currentScenario = ctrl.triggerScenario;
            if (ctrl.triggerScenario === TrafficScenario.PartnerOutage) {
              partnerSim.setFaultMode(FaultMode.Flaky503);
            } else if (ctrl.triggerScenario === TrafficScenario.Normal) {
              partnerSim.setFaultMode(FaultMode.Healthy);
            }
            const orders = generateScenarioOrders(ctrl.triggerScenario, ctrl.burstCount ?? 24, clock.getUtcNow());
            ingestRaw(orders, orders.length >= 10 ? IngestMode.Bulk : IngestMode.Single);
          }
          const telemetry = buildTelemetry();
          sse.broadcast({ kind: 'snapshot', rows: hub.getTopSnapshot(), telemetry, timestampMs: clock.getUtcNow() });
          sendJson(res, 200, { telemetry });
          return;
        }

        if (req.method === 'GET' && tryServeStatic(pathname, res) === StaticServeResult.Served) {
          return;
        }

        sendJson(res, 404, { error: 'Route not found' });
      } catch (err) {
        sendJson(res, 500, { error: err instanceof Error ? err.message : 'Internal server error' });
      }
    })();
  });

  const host = options.host ?? CLEARFLOW_DEFAULTS.serverHost;
  const port = options.port ?? CLEARFLOW_DEFAULTS.serverPort;
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve());
  });

  if (options.seedMode === SeedMode.SeedInitial) {
    ingestRaw(generateScenarioOrders(TrafficScenario.Normal, 28, clock.getUtcNow()));
  }

  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to resolve ClearFlow server port.');
  }

  return {
    baseUrl: `http://${host}:${String(addr.port)}`,
    partnerUrl: partnerSim.baseUrl,
    ingestRaw,
    async close(): Promise<void> {
      heartbeatTimer.dispose();
      lifecycleAbort.abort();
      unsubscribeTop();
      sse.closeAll();
      await Promise.allSettled([heartbeatLoop]);
      await mesh.drainAndDispose();
      hub.dispose();
      limiter.dispose();
      await partnerSim.close();
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      repo.close();
      await disposeWorkerPool();
    },
  };
}
