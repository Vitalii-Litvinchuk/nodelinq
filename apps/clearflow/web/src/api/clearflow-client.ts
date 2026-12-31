/**
 * REST + SSE client adapter communicating with the ClearFlow Node.js server.
 */

import type {
  AnalyticsCountryRow,
  BatchDecisionResponse,
  ClearedOrderRecord,
  DecisionPatchRequest,
  IngestResponse,
  RawOrderInput,
  SseEnvelope,
  TelemetrySnapshot,
} from '../../../shared/contracts.ts';

export interface AnalyticsPayload {
  readonly countries: readonly AnalyticsCountryRow[];
  readonly sqlPreview: {
    readonly sqlite: string;
    readonly postgres: string;
  };
  readonly telemetry: TelemetrySnapshot;
}

/** Subscribe to live SSE updates from GET /api/stream with automatic cleanup. */
export function connectClearFlowStream(
  onEnvelope: (envelope: SseEnvelope) => void,
  onStatus: (status: 'connected' | 'reconnecting') => void,
): () => void {
  const source = new EventSource('/api/stream');

  const handleEvent = (ev: MessageEvent<string>): void => {
    try {
      const parsed = JSON.parse(ev.data) as SseEnvelope;
      onEnvelope(parsed);
      onStatus('connected');
    } catch {
      // Ignore malformed SSE frame
    }
  };

  source.addEventListener('snapshot', handleEvent as EventListener);
  source.addEventListener('telemetry', handleEvent as EventListener);
  source.addEventListener('open', () => onStatus('connected'));
  source.addEventListener('error', () => onStatus('reconnecting'));

  return () => {
    source.close();
  };
}

/** Submit staged operator decisions and handle HTTP 200 or HTTP 207 Multi-Status. */
export async function commitDecisionsApi(
  patches: readonly DecisionPatchRequest[],
): Promise<BatchDecisionResponse> {
  const res = await fetch('/api/decisions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ patches }),
  });
  if (res.status !== 200 && res.status !== 207) {
    throw new Error(`Decision commit failed (HTTP ${String(res.status)})`);
  }
  return (await res.json()) as BatchDecisionResponse;
}

/** Fetch persisted orders across all statuses from GET /api/orders. */
export async function fetchOrdersApi(limit = 200, signal?: AbortSignal): Promise<readonly ClearedOrderRecord[]> {
  const res = await fetch(`/api/orders?minRisk=0&limit=${String(limit)}`, signal ? { signal } : undefined);
  if (!res.ok) {
    throw new Error(`Could not load orders (${String(res.status)})`);
  }
  const body = (await res.json()) as { readonly rows: readonly ClearedOrderRecord[] };
  return body.rows;
}

/** Submit one or more new orders into the ClearFlow review pipeline. */
export async function ingestOrdersApi(orders: readonly RawOrderInput[]): Promise<IngestResponse> {
  const res = await fetch('/api/ingest', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(orders),
  });
  const body = (await res.json()) as IngestResponse;
  if (res.status !== 202 && res.status !== 200) {
    throw new Error(res.status === 429 ? 'Rate limit reached. Try again in a moment.' : 'Order was rejected.');
  }
  return body;
}

/** Fetch Drizzle SQL pushdown country analytics and dual-dialect SQL preview. */
export async function fetchAnalyticsApi(signal?: AbortSignal): Promise<AnalyticsPayload> {
  const res = await fetch('/api/analytics', signal ? { signal } : undefined);
  if (!res.ok) {
    throw new Error(`Analytics fetch failed (HTTP ${String(res.status)})`);
  }
  return (await res.json()) as AnalyticsPayload;
}
