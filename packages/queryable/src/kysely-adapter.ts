/**
 * Structural Kysely adapter (`@nodelinq/queryable/kysely`).
 * Zero runtime dependency on `kysely` — works across Kysely 0.27–0.30+.
 */

import { ExprOp, QUERYABLE_MESSAGES } from './config.ts';
import type { PredicateExpr, ProjectionSpec, Queryable } from './contracts.ts';

/** Supported binary and null-check operators emitted by the Kysely adapter. */
export type KyselyBinaryOp =
  | '='
  | '!='
  | '>'
  | '>='
  | '<'
  | '<='
  | 'in'
  | 'not in'
  | 'like'
  | 'ilike'
  | 'is'
  | 'is not';

/** Minimal structural surface of Kysely's ExpressionBuilder. */
export interface KyselyExpressionBuilderLike<TExpr = unknown> {
  (column: string | TExpr, op: KyselyBinaryOp, value: unknown): TExpr;
  and(exprs: readonly TExpr[]): TExpr;
  or(exprs: readonly TExpr[]): TExpr;
  not(expr: TExpr): TExpr;
  lit(value: unknown): TExpr;
  fn: Record<string, (col: string) => { as(alias: string): TExpr }>;
}

/** Minimal structural surface of Kysely's SelectQueryBuilder. */
export interface KyselySelectBuilderLike<TResult = unknown> {
  selectAll(): KyselySelectBuilderLike<TResult>;
  select(selection: unknown): KyselySelectBuilderLike<TResult>;
  distinct(): KyselySelectBuilderLike<TResult>;
  where(expr: unknown): KyselySelectBuilderLike<TResult>;
  groupBy(cols: readonly string[]): KyselySelectBuilderLike<TResult>;
  orderBy(col: string, direction: 'asc' | 'desc'): KyselySelectBuilderLike<TResult>;
  limit(limit: number): KyselySelectBuilderLike<TResult>;
  offset(offset: number): KyselySelectBuilderLike<TResult>;
  execute(): Promise<TResult[]>;
}

/** Minimal structural surface of Kysely<DB>. */
export interface KyselyDatabaseLike {
  selectFrom(table: string): KyselySelectBuilderLike;
}

function buildKyselyPredicate<TExpr>(eb: KyselyExpressionBuilderLike<TExpr>, expr: PredicateExpr): TExpr {
  switch (expr.kind) {
    case 'const':
      return expr.value ? eb.lit(1) : eb(eb.lit(1), '=', eb.lit(0));
    case 'not':
      return eb.not(buildKyselyPredicate(eb, expr.expr));
    case 'and':
      return eb.and([buildKyselyPredicate(eb, expr.left), buildKyselyPredicate(eb, expr.right)]);
    case 'or':
      return eb.or([buildKyselyPredicate(eb, expr.left), buildKyselyPredicate(eb, expr.right)]);
    case 'compare': {
      switch (expr.op) {
        case ExprOp.Eq:
          return eb(expr.column, '=', expr.value);
        case ExprOp.Neq:
          return eb(expr.column, '!=', expr.value);
        case ExprOp.Gt:
          return eb(expr.column, '>', expr.value);
        case ExprOp.Gte:
          return eb(expr.column, '>=', expr.value);
        case ExprOp.Lt:
          return eb(expr.column, '<', expr.value);
        case ExprOp.Lte:
          return eb(expr.column, '<=', expr.value);
        case ExprOp.In:
          return (expr.values?.length ?? 0) === 0 ? eb(eb.lit(1), '=', eb.lit(0)) : eb(expr.column, 'in', expr.values);
        case ExprOp.NotIn:
          return (expr.values?.length ?? 0) === 0 ? eb.lit(1) : eb(expr.column, 'not in', expr.values);
        case ExprOp.Between:
          return eb.and([eb(expr.column, '>=', expr.value), eb(expr.column, '<=', expr.high)]);
        case ExprOp.Like:
          return eb(expr.column, 'like', expr.value);
        case ExprOp.Ilike:
          return eb(expr.column, 'ilike', expr.value);
        case ExprOp.IsNull:
          return eb(expr.column, 'is', null);
        case ExprOp.IsNotNull:
          return eb(expr.column, 'is not', null);
        default:
          throw new TypeError(QUERYABLE_MESSAGES.unsupportedOperator(String(expr.op)));
      }
    }
  }
}

function buildKyselyAggregate<TExpr>(eb: KyselyExpressionBuilderLike<TExpr>, spec: ProjectionSpec): TExpr {
  const fnName = spec.aggregate ?? 'count';
  const fn = eb.fn[fnName];
  if (typeof fn !== 'function') {
    throw new TypeError(QUERYABLE_MESSAGES.unsupportedOperator(fnName));
  }
  const col = spec.column ?? 'id';
  return fn(col).as(spec.alias);
}

/** Compile a `@nodelinq/queryable` plan into a Kysely SelectQueryBuilder preserving TResult. */
export function toKyselyQuery<T extends object, TResult extends object = T>(
  db: KyselyDatabaseLike,
  plan: Queryable<T, TResult>,
): KyselySelectBuilderLike<TResult> {
  const ir = plan.toIR();
  let qb = db.selectFrom(ir.table) as KyselySelectBuilderLike<TResult>;

  if (ir.distinct) {
    qb = qb.distinct();
  }

  if (ir.select === undefined || ir.select.length === 0) {
    qb = qb.selectAll();
  } else {
    const specs = ir.select;
    qb = qb.select((eb: KyselyExpressionBuilderLike) =>
      specs.map((spec) =>
        spec.kind === 'column'
          ? (spec.column ?? spec.alias) === spec.alias
            ? (spec.column ?? spec.alias)
            : `${spec.column ?? spec.alias} as ${spec.alias}`
          : buildKyselyAggregate(eb, spec),
      ),
    );
  }

  if (ir.where !== undefined) {
    const whereExpr = ir.where;
    qb = qb.where((eb: KyselyExpressionBuilderLike) => buildKyselyPredicate(eb, whereExpr));
  }

  if (ir.groupBy !== undefined && ir.groupBy.length > 0) {
    qb = qb.groupBy(ir.groupBy);
  }

  for (let i = 0; i < ir.orderBy.length; i++) {
    const order = ir.orderBy[i]!;
    qb = qb.orderBy(order.column, order.direction);
  }

  if (ir.limit !== undefined) {
    qb = qb.limit(ir.limit);
  }
  if (ir.offset !== undefined) {
    qb = qb.offset(ir.offset);
  }
  return qb;
}
