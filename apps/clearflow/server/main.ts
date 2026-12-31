/**
 * ClearFlow standalone server entry point with clean signal-driven shutdown.
 */

import { CLEARFLOW_DEFAULTS, SeedMode, WorkerExecutionMode } from '../shared/config.ts';
import { startClearFlowServer } from './http-server.ts';

async function main(): Promise<void> {
  const port = Number(process.env.CLEARFLOW_PORT ?? CLEARFLOW_DEFAULTS.serverPort);
  const dbPath = process.env.CLEARFLOW_DB_PATH ?? ':memory:';
  const app = await startClearFlowServer({
    port: Number.isFinite(port) ? port : CLEARFLOW_DEFAULTS.serverPort,
    dbPath,
    seedMode: SeedMode.SeedInitial,
    workerMode: WorkerExecutionMode.WorkerThreads,
  });

  console.log(`[ClearFlow] Server listening at ${app.baseUrl} (Partner Gateway: ${app.partnerUrl})`);

  const shutdown = async (): Promise<void> => {
    console.log('[ClearFlow] Shutting down gracefully...');
    await app.close();
    process.exit(0);
  };

  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());
}

void main();
