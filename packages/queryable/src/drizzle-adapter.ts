/**
 * Structural Drizzle ORM adapter (`@nodelinq/queryable/drizzle`).
 * Always emits a SINGLE `.where(...)` call (via `ops.and(...)`) so Drizzle `.$dynamic()`
 * queries never silently overwrite earlier filters.
 */

import { ExprOp, QUERYABLE_MESSAGES } from './config.ts';
import type { PredicateExpr, ProjectionSpec, Queryable } from './contracts.ts';

/** Drizzle helper operators passed cleanly by the caller (zero runtime lock-in). */
export interface DrizzleOperators {
  and(...conds: unknown[]): unknown;
  or(...conds: unknown[]): unknown;
  not(cond: unknown): unknown;
  eq(col: unknown, val: unknown): unknown;
  ne(col: unknown, val: unknown): unknown;
  gt(col: unknown, val: unknown): unknown;
  gte(col: unknown, val: unknown): unknown;
  lt(col: unknown, val: unknown): unknown;
  lte(col: unknown, val: unknown): unknown;
  inArray(col: unknown, vals: unknown[]): unknown;
  notInArray(col: unknown, vals: unknown[]): unknown;
  isNull(col: unknown): unknown;
  isNotNull(col: unknown): unknown;
  like(col: unknown, pattern: string): unknown;
  ilike?(col: unknown, pattern: string): unknown;
  between(col: unknown, low: unknown, high: unknown): unknown;
  asc(col: unknown): unknown;
  desc(col: unknown): unknown;
  sql: (strings: TemplateStringsArray, ...values: unknown[]) => unknown;
}

/** Minimal structural surface of a Drizzle select query builder. */
export interface DrizzleQueryBuilderLike {
  from(table: unknown): DrizzleQueryBuilderLike;
  where(condition: unknown): DrizzleQueryBuilderLike;
  groupBy(...cols: unknown[]): DrizzleQueryBuilderLike;
  orderBy(...cols: unknown[]): DrizzleQueryBuilderLike;
  limit(n: number): DrizzleQueryBuilderLike;
  offset(n: number): DrizzleQueryBuilderLike;
}

/** Minimal structural surface of a Drizzle database instance. */
export interface DrizzleDatabaseLike {
  select(fields?: Record<string, unknown>): DrizzleQueryBuilderLike;
  selectDistinct?(fields?: Record<string, unknown>): DrizzleQueryBuilderLike;
}

function mapOperator(
  table: Record<string, unknown>,
  node: Extract<PredicateExpr, { kind: 'compare' }>,
  ops: DrizzleOperators,
): unknown {
  const col = table[node.column];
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

function buildDrizzlePredicate(
  table: Record<string, unknown>,
  expr: PredicateExpr,
  ops: DrizzleOperators,
): unknown {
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

function buildDrizzleSelectShape(
  table: Record<string, unknown>,
  specs: readonly ProjectionSpec[],
  ops: DrizzleOperators,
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

/** Compile a `@nodelinq/queryable` plan into a Drizzle ORM query builder (single `.where()` call). */
export function toDrizzleQuery<T extends object, TResult extends object>(
  db: DrizzleDatabaseLike,
  table: Record<string, unknown>,
  plan: Queryable<T, TResult>,
  ops: DrizzleOperators,
): DrizzleQueryBuilderLike {
  const ir = plan.toIR();
  const fields = ir.select === undefined || ir.select.length === 0 ? undefined : buildDrizzleSelectShape(table, ir.select, ops);
  let qb =
    ir.distinct && typeof db.selectDistinct === 'function'
      ? db.selectDistinct(fields).from(table)
      : db.select(fields).from(table);

  if (ir.where !== undefined) {
    qb = qb.where(buildDrizzlePredicate(table, ir.where, ops));
  }
  if (ir.groupBy !== undefined && ir.groupBy.length > 0) {
    qb = qb.groupBy(...ir.groupBy.map((c) => table[c]));
  }
  if (ir.orderBy.length > 0) {
    qb = qb.orderBy(
      ...ir.orderBy.map((o) => (o.direction === 'desc' ? ops.desc(table[o.column]) : ops.asc(table[o.column]))),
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
