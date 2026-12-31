/**
 * Loopback Partner Gateway HTTP simulator (FX / BIN / Auth) with live fault injection
 * so @nodelinq/async/resilience exercises real HTTP timeouts, retries, hedging, and breakers.
 */

import http from 'node:http';
import { FaultMode, FX_TO_USD, type FaultModeKind } from '../../shared/config.ts';

export interface PartnerSimulator {
  readonly baseUrl: string;
  getFaultMode(): FaultModeKind;
  setFaultMode(mode: FaultModeKind): void;
  getRequestCount(): number;
  close(): Promise<void>;
}

/** Start an ephemeral loopback HTTP server simulating external payment/FX authorization. */
export async function startPartnerSimulator(initialMode: FaultModeKind = FaultMode.Healthy): Promise<PartnerSimulator> {
  let mode: FaultModeKind = initialMode;
  let requestCount = 0;

  const server = http.createServer((req, res) => {
    requestCount++;
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (reqUrl.pathname !== '/auth') {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found' }));
      return;
    }

    const orderId = reqUrl.searchParams.get('orderId') ?? 'unknown';
    const currency = (reqUrl.searchParams.get('currency') ?? 'USD').toUpperCase();
    const bin = reqUrl.searchParams.get('bin') ?? '411111';
    const highRiskBin = bin.startsWith('4000') || bin.startsWith('5100') || bin.startsWith('4222') || bin.startsWith('5500');
    const fxRate = FX_TO_USD[currency as keyof typeof FX_TO_USD] ?? 1.0;

    const sendOk = (): void => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          orderId,
          authorized: true,
          authCode: `AUTH-${orderId.slice(-6).toUpperCase()}`,
          fxRate,
          binRiskScore: highRiskBin ? 0.78 : 0.14,
        }),
      );
    };

    if (mode === FaultMode.RateLimited429) {
      res.writeHead(429, { 'content-type': 'application/json', 'retry-after': '1' });
      res.end(JSON.stringify({ error: 'Partner rate limit exceeded' }));
      return;
    }

    if (mode === FaultMode.Flaky503) {
      if (requestCount % 3 !== 0) {
        res.writeHead(503, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'Upstream partner unavailable' }));
        return;
      }
      sendOk();
      return;
    }

    if (mode === FaultMode.Slow) {
      const delayMs = requestCount % 2 === 1 ? 650 : 25;
      const timer = setTimeout(sendOk, delayMs);
      timer.unref();
      return;
    }

    sendOk();
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind PartnerSimulator loopback port.');
  }

  return {
    baseUrl: `http://127.0.0.1:${String(addr.port)}`,
    getFaultMode: () => mode,
    setFaultMode: (next: FaultModeKind) => {
      mode = next;
    },
    getRequestCount: () => requestCount,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
