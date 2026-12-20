/**
 * Kysely integration over built-in `node:sqlite` (zero native build) and PostgreSQL (`pg`).
 * Uses a minimal in-repo Kysely dialect for `node:sqlite` supporting both `.execute()` and `.stream()`.
 */

import type { DatabaseSync, StatementSync } from 'node:sqlite';
import {
  CompiledQuery,
  Kysely,
  PostgresDialect,
  SqliteAdapter,
  SqliteIntrospector,
  SqliteQueryCompiler,
  type DatabaseConnection,
  type Dialect,
  type Driver,
  type QueryResult,
  type TransactionSettings,
} from 'kysely';
import type pg from 'pg';
import Cursor from 'pg-cursor';
import type { RawSqliteOrderEventRow } from './contracts.ts';

/** Kysely database schema matching `order_events`. */
export interface KyselyDatabase {
  order_events: RawSqliteOrderEventRow;
}

class NodeSqliteConnection implements DatabaseConnection {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  async executeQuery<R>(compiledQuery: CompiledQuery): Promise<QueryResult<R>> {
    const stmt: StatementSync = this.db.prepare(compiledQuery.sql);
    const params = compiledQuery.parameters as (string | number | bigint | Uint8Array | null)[];
    const trimmed = compiledQuery.sql.trimStart().toUpperCase();
    if (trimmed.startsWith('SELECT') || trimmed.startsWith('WITH') || trimmed.startsWith('PRAGMA') || trimmed.startsWith('EXPLAIN')) {
      const rows = stmt.all(...params) as R[];
      return { rows };
    }
    const info = stmt.run(...params);
    return {
      rows: [],
      numAffectedRows: BigInt(info.changes),
      insertId: BigInt(info.lastInsertRowid),
    };
  }

  async *streamQuery<R>(compiledQuery: CompiledQuery, chunkSize = 1): AsyncIterableIterator<QueryResult<R>> {
    const stmt: StatementSync = this.db.prepare(compiledQuery.sql);
    const params = compiledQuery.parameters as (string | number | bigint | Uint8Array | null)[];
    let batch: R[] = [];
    for (const row of stmt.iterate(...params)) {
      batch.push(row as R);
      if (batch.length >= chunkSize) {
        yield { rows: batch };
        batch = [];
      }
    }
    if (batch.length > 0) {
      yield { rows: batch };
    }
  }
}

class NodeSqliteDriver implements Driver {
  private readonly connection: NodeSqliteConnection;

  constructor(db: DatabaseSync) {
    this.connection = new NodeSqliteConnection(db);
  }

  async init(): Promise<void> {}
  async acquireConnection(): Promise<DatabaseConnection> {
    return this.connection;
  }
  async beginTransaction(_conn: DatabaseConnection, _settings: TransactionSettings): Promise<void> {
    throw new Error('Transactions are not used in this read-only benchmark dialect.');
  }
  async commitTransaction(): Promise<void> {}
  async rollbackTransaction(): Promise<void> {}
  async releaseConnection(): Promise<void> {}
  async destroy(): Promise<void> {}
}

/** Build a lightweight Kysely dialect backed by Node.js 24 built-in `node:sqlite`. */
export function kyselyNodeSqliteDialect(db: DatabaseSync): Dialect {
  return {
    createAdapter: () => new SqliteAdapter(),
    createDriver: () => new NodeSqliteDriver(db),
    createIntrospector: (kyselyDb) => new SqliteIntrospector(kyselyDb),
    createQueryCompiler: () => new SqliteQueryCompiler(),
  };
}

/** Create a Kysely instance over `node:sqlite`. */
export function createKyselySqlite(db: DatabaseSync): Kysely<KyselyDatabase> {
  return new Kysely<KyselyDatabase>({
    dialect: kyselyNodeSqliteDialect(db),
  });
}

/** Create a Kysely instance over PostgreSQL (`pg.Pool`) with `pg-cursor` streaming enabled. */
export function createKyselyPg(pool: pg.Pool): Kysely<KyselyDatabase> {
  return new Kysely<KyselyDatabase>({
    dialect: new PostgresDialect({ pool, cursor: Cursor }),
  });
}
