/**
 * In-memory SQLite WASM engine (sql.js) seeded with the active OpsDataset from fakeapi.dev.
 */

import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import sqlWasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import type { OrderRecord } from '../data/fakeapi.ts';

export interface SqlExecutionResult {
  readonly columns: readonly string[];
  readonly rows: readonly Record<string, SqlValue>[];
  readonly explain: readonly string[];
  readonly durationMs: number;
}

let sqlPromise: ReturnType<typeof initSqlJs> | undefined;

async function getSqlRuntime() {
  if (sqlPromise === undefined) {
    sqlPromise = initSqlJs({ locateFile: () => sqlWasmUrl });
  }
  return sqlPromise;
}

/** Build a fresh in-memory SQLite database populated with the active orders. */
export async function createOrdersSqliteDb(orders: readonly OrderRecord[]): Promise<Database> {
  const SQL = await getSqlRuntime();
  const db = new SQL.Database();
  db.exec(`
    CREATE TABLE order_events (
      id INTEGER PRIMARY KEY,
      code TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      country_code TEXT NOT NULL,
      category TEXT NOT NULL,
      product_title TEXT NOT NULL,
      status TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      total_cents INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX idx_oe_status ON order_events (status);
  `);

  db.exec('BEGIN TRANSACTION');
  const stmt = db.prepare(
    'INSERT INTO order_events (id, code, customer_name, country_code, category, product_title, status, payment_method, total_cents, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  try {
    for (let i = 0; i < orders.length; i++) {
      const r = orders[i]!;
      stmt.run([
        r.id,
        r.code,
        r.customer_name,
        r.country_code,
        r.category,
        r.product_title,
        r.status,
        r.payment_method,
        r.total_cents,
        r.created_at,
      ]);
    }
    db.exec('COMMIT');
  } finally {
    stmt.free();
  }
  return db;
}

/** Execute a parameterized SQL query and collect SQLite EXPLAIN QUERY PLAN output. */
export function runSqliteWithPlan(
  db: Database,
  sql: string,
  params: readonly unknown[],
): SqlExecutionResult {
  const bound = params as SqlValue[];
  const t0 = performance.now();
  const stmt = db.prepare(sql);
  const rows: Record<string, SqlValue>[] = [];
  let columns: string[] = [];
  try {
    stmt.bind(bound);
    columns = stmt.getColumnNames();
    while (stmt.step()) {
      rows.push(stmt.getAsObject());
    }
  } finally {
    stmt.free();
  }
  const durationMs = performance.now() - t0;

  const explainStmt = db.prepare(`EXPLAIN QUERY PLAN ${sql}`);
  const explain: string[] = [];
  try {
    explainStmt.bind(bound);
    while (explainStmt.step()) {
      const row = explainStmt.getAsObject();
      explain.push(String(row.detail ?? JSON.stringify(row)));
    }
  } finally {
    explainStmt.free();
  }

  return { columns, rows, explain, durationMs };
}
