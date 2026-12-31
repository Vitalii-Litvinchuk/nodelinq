/**
 * Server-Sent Events (SSE) broadcaster pushing LiveView snapshots and telemetry ticks
 * to all connected Operations Desk clients.
 */

import type http from 'node:http';
import type { SseEnvelope } from '../../shared/contracts.ts';

export interface SseBroker {
  readonly clientCount: number;
  attach(req: http.IncomingMessage, res: http.ServerResponse, initial: SseEnvelope): void;
  broadcast(envelope: SseEnvelope): void;
  closeAll(): void;
}

/** Create an SSE fan-out broker with automatic disconnect cleanup. */
export function createSseBroker(): SseBroker {
  const clients = new Set<http.ServerResponse>();

  const formatFrame = (envelope: SseEnvelope): string => `event: ${envelope.kind}\ndata: ${JSON.stringify(envelope)}\n\n`;

  return {
    get clientCount(): number {
      return clients.size;
    },
    attach(req: http.IncomingMessage, res: http.ServerResponse, initial: SseEnvelope): void {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      });
      res.write(': connected\n\n');
      res.write(formatFrame(initial));
      clients.add(res);

      const cleanup = (): void => {
        clients.delete(res);
      };
      req.once('close', cleanup);
      res.once('close', cleanup);
      res.once('error', cleanup);
    },
    broadcast(envelope: SseEnvelope): void {
      if (clients.size === 0) return;
      const frame = formatFrame(envelope);
      for (const res of clients) {
        if (res.destroyed || res.writableEnded) {
          clients.delete(res);
          continue;
        }
        try {
          res.write(frame);
        } catch {
          clients.delete(res);
        }
      }
    },
    closeAll(): void {
      for (const res of clients) {
        if (!res.writableEnded) res.end();
      }
      clients.clear();
    },
  };
}
