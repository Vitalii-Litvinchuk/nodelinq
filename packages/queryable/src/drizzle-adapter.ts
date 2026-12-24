/**
 * Structural Drizzle ORM adapter (`@nodelinq/queryable/drizzle`).
 * Always emits a SINGLE `.where(...)` call (via `ops.and(...)`) so Drizzle `.$dynamic()`
 * queries never silently overwrite earlier filters.
 */

import { ExprOp, QUERYABLE_MESSAGES } from './config.ts';
import type { PredicateExpr, ProjectionSpec, Queryable } from './contracts.ts';

/** Drizzle helper operators passed cleanly by the caller (zero runtime lock-in). */
export interface DrizzleOperators<TExpr = unknown, TCol = unknown> {
  and(...conds: TExpr[]): TExpr;
  or(...conds: TExpr[]): TExpr;
  not(cond: TExpr): TExpr;
  eq(col: TCol, val: unknown): TExpr;
  ne(col: TCol, val: unknown): TExpr;
  gt(col: TCol, val: unknown): TExpr;
  gte(col: TCol, val: unknown): TExpr;
  lt(col: TCol, val: unknown): TExpr;
  lte(col: TCol, val: unknown): TExpr;
  inArray(col: TCol, vals: unknown[]): TExpr;
  notInArray(col: TCol, vals: unknown[]): TExpr;
  isNull(col: TCol): TExpr;
  isNotNull(col: TCol): TExpr;
  like(col: TCol, pattern: string): TExpr;
  ilike?(col: TCol, pattern: string): TExpr;
  between(col: TCol, low: unknown, high: unknown): TExpr;
  asc(col: TCol): TExpr;
  desc(col: TCol): TExpr;
  sql: (strings: TemplateStringsArray, ...values: unknown[]) => TExpr;
}

/** Minimal structural surface of a Drizzle select query builder preserving TResult. */
export interface DrizzleQueryBuilderLike<TResult = unknown> {
  from(table: unknown): DrizzleQueryBuilderLike<TResult>;
  where(condition: unknown): DrizzleQueryBuilderLike<TResult>;
  groupBy(...cols: unknown[]): DrizzleQueryBuilderLike<TResult>;
  orderBy(...cols: unknown[]): DrizzleQueryBuilderLike<TResult>;
  limit(n: number): DrizzleQueryBuilderLike<TResult>;
  offset(n: number): DrizzleQueryBuilderLike<TResult>;
  execute?(): Promise<TResult[]>;
}

/** Minimal structural surface of a Drizzle database instance. */
export interface DrizzleDatabaseLike {
  select(fields?: Record<string, unknown>): DrizzleQueryBuilderLike;
  selectDistinct?(fields?: Record<string, unknown>): DrizzleQueryBuilderLike;
}

function mapOperator<TExpr, TCol>(
  table: Partial<Readonly<Record<string, TCol>>>,
  node: Extract<PredicateExpr, { kind: 'compare' }>,
  ops: DrizzleOperators<TExpr, TCol>,
): TExpr {
  const col = table[node.column] as TCol;
  switch (node.op) {
    case ExprOp.Eq:
      return ops.eq(col, node.value);
    case ExprOp.Neq:
      return ops.ne(col, node.value);
    case ExprOp.Gt:
      return ops.gt(col, node.value);
    case ExprOp.Gte:
      return ops.gte(col, node.value);
    case ExprOp.Lt:
      return ops.lt(col, node.value);
    case ExprOp.Lte:
      return ops.lte(col, node.value);
    case ExprOp.In:
      return (node.values?.length ?? 0) === 0 ? ops.sql`1 = 0` : ops.inArray(col, [...(node.values ?? [])]);
    case ExprOp.NotIn:
      return (node.values?.length ?? 0) === 0 ? ops.sql`1 = 1` : ops.notInArray(col, [...(node.values ?? [])]);
    case ExprOp.Between:
      return ops.between(col, node.value, node.high);
    case ExprOp.Like:
      return ops.like(col, String(node.value));
    case ExprOp.Ilike:
      return ops.ilike ? ops.ilike(col, String(node.value)) : ops.sql`LOWER(${col}) LIKE LOWER(${String(node.value)})`;
    case ExprOp.IsNull:
      return ops.isNull(col);
    case ExprOp.IsNotNull:
      return ops.isNotNull(col);
    default:
      throw new TypeError(QUERYABLE_MESSAGES.unsupportedOperator(String(node.op)));
  }
}

function buildDrizzlePredicate<TExpr, TCol>(
  table: Partial<Readonly<Record<string, TCol>>>,
  expr: PredicateExpr,
  ops: DrizzleOperators<TExpr, TCol>,
): TExpr {
  switch (expr.kind) {
    case 'const':
      return expr.value ? ops.sql`1 = 1` : ops.sql`1 = 0`;
    case 'not':
      return ops.not(buildDrizzlePredicate(table, expr.expr, ops));
    case 'and':
      return ops.and(buildDrizzlePredicate(table, expr.left, ops), buildDrizzlePredicate(table, expr.right, ops));
    case 'or':
      return ops.or(buildDrizzlePredicate(table, expr.left, ops), buildDrizzlePredicate(table, expr.right, ops));
    case 'compare':
      return mapOperator(table, expr, ops);
  }
}

function buildDrizzleSelectShape<TExpr, TCol>(
  table: Partial<Readonly<Record<string, TCol>>>,
  specs: readonly ProjectionSpec[],
  ops: DrizzleOperators<TExpr, TCol>,
): Record<string, unknown> {
  const shape: Record<string, unknown> = {};
  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i]!;
    if (spec.kind === 'column') {
      shape[spec.alias] = table[spec.column ?? spec.alias];
    } else {
      const col = spec.column === undefined ? ops.sql`*` : table[spec.column];
      switch (spec.aggregate) {
        case 'count':
          shape[spec.alias] = ops.sql`COUNT(${col})`;
          break;
        case 'sum':
          shape[spec.alias] = ops.sql`SUM(${col})`;
          break;
        case 'min':
          shape[spec.alias] = ops.sql`MIN(${col})`;
          break;
        case 'max':
          shape[spec.alias] = ops.sql`MAX(${col})`;
          break;
        case 'avg':
          shape[spec.alias] = ops.sql`AVG(${col})`;
          break;
        default:
          throw new TypeError(QUERYABLE_MESSAGES.unsupportedOperator(String(spec.aggregate)));
      }
    }
  }
  return shape;
}

/** Compile a `@nodelinq/queryable` plan into a Drizzle ORM query builder (single `.where()` call), preserving TResult. */
export function toDrizzleQuery<
  T extends object,
  TResult extends object = T,
  TExpr = unknown,
  TCol = unknown,
>(
  db: DrizzleDatabaseLike,
  table: Partial<Readonly<Record<keyof T & string, TCol>>>,
  plan: Queryable<T, TResult>,
  ops: DrizzleOperators<TExpr, TCol>,
): DrizzleQueryBuilderLike<TResult> {
  const ir = plan.toIR();
  const tableCols = table as Partial<Readonly<Record<string, TCol>>>;
  const fields = ir.select === undefined || ir.select.length === 0 ? undefined : buildDrizzleSelectShape(tableCols, ir.select, ops);
  let qb = (
    ir.distinct && typeof db.selectDistinct === 'function'
      ? db.selectDistinct(fields).from(table)
      : db.select(fields).from(table)
  ) as DrizzleQueryBuilderLike<TResult>;

  if (ir.where !== undefined) {
    qb = qb.where(buildDrizzlePredicate(tableCols, ir.where, ops));
  }
  if (ir.groupBy !== undefined && ir.groupBy.length > 0) {
    qb = qb.groupBy(...ir.groupBy.map((c) => tableCols[c]));
  }
  if (ir.orderBy.length > 0) {
    qb = qb.orderBy(
      ...ir.orderBy.map((o) => (o.direction === 'desc' ? ops.desc(tableCols[o.column] as TCol) : ops.asc(tableCols[o.column] as TCol))),
    );
  }
  if (ir.limit !== undefined) {
    qb = qb.limit(ir.limit);
  }
  if (ir.offset !== undefined) {
    qb = qb.offset(ir.offset);
  }
  return qb;
}
