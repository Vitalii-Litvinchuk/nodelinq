declare module 'pg-cursor' {
  import type { Submittable } from 'pg';

  export default class Cursor<T = Record<string, unknown>> implements Submittable {
    constructor(text: string, values?: unknown[], config?: Record<string, unknown>);
    submit(connection: unknown): void;
    read(rowCount: number): Promise<T[]>;
    close(): Promise<void>;
  }
}
