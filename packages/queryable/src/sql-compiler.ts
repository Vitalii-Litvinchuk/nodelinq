/**
 * Parameterized SQL compiler for QueryPlanIR supporting SQLite and PostgreSQL.
 * All values are bound strictly as parameters; all identifiers pass allowlist validation.
 */

import { BooleanMode, ExprOp, QUERYABLE_MESSAGES, SqlDialect } from './config.ts';
import type {
  BooleanStorageMode,
  CompiledSql,
  CompileOptions,
  PredicateExpr,
  ProjectionSpec,
  QueryPlanIR,
  SqlDialectKind,
} from './contracts.ts';
import { assertFiniteParam, assertSafeIdentifier } from './expr-proxy.ts';

function quoteIdent(name: string): string {
  return `"${assertSafeIdentifier(name)}"`;
}

function normalizeParam(value: unknown, booleanMode: BooleanStorageMode): unknown {
  if (typeof value === 'boolean') {
    return booleanMode === BooleanMode.Integer ? (value ? 1 : 0) : value;
  }
  return assertFiniteParam(value);
}

function compileComparison(
  node: Extract<PredicateExpr, { kind: 'compare' }>,
  dialect: SqlDialectKind,
  booleanMode: BooleanStorageMode,
  bind: (value: unknown) => string,
): string {
  const col = quoteIdent(node.column);
  switch (node.op) {
    case ExprOp.Eq:
      return `${col} = ${bind(normalizeParam(node.value, booleanMode))}`;
    case ExprOp.Neq:
      return `${col} <> ${bind(normalizeParam(node.value, booleanMode))}`;
    case ExprOp.Gt:
      return `${col} > ${bind(normalizeParam(node.value, booleanMode))}`;
    case ExprOp.Gte:
      return `${col} >= ${bind(normalizeParam(node.value, booleanMode))}`;
    case ExprOp.Lt:
      return `${col} < ${bind(normalizeParam(node.value, booleanMode))}`;
    case ExprOp.Lte:
      return `${col} <= ${bind(normalizeParam(node.value, booleanMode))}`;
    case ExprOp.In: {
      const vals = node.values ?? [];
      if (vals.length === 0) {
        return '1 = 0';
      }
      const placeholders = vals.map((v) => bind(normalizeParam(v, booleanMode))).join(', ');
      return `${col} IN (${placeholders})`;
    }
    case ExprOp.NotIn: {
      const vals = node.values ?? [];
      if (vals.length === 0) {
        return '1 = 1';
      }
      const placeholders = vals.map((v) => bind(normalizeParam(v, booleanMode))).join(', ');
      return `${col} NOT IN (${placeholders})`;
    }
    case ExprOp.Between:
      return `${col} BETWEEN ${bind(normalizeParam(node.value, booleanMode))} AND ${bind(normalizeParam(node.high, booleanMode))}`;
    case ExprOp.Like:
      return `${col} LIKE ${bind(node.value)}`;
    case ExprOp.Ilike:
      if (dialect === SqlDialect.Postgres) {
        return `${col} ILIKE ${bind(node.value)}`;
      }
      return `LOWER(${col}) LIKE LOWER(${bind(node.value)})`;
    case ExprOp.IsNull:
      return `${col} IS NULL`;
    case ExprOp.IsNotNull:
      return `${col} IS NOT NULL`;
    default:
      throw new TypeError(QUERYABLE_MESSAGES.unsupportedOperator(String(node.op)));
  }
}

function compilePredicate(
  expr: PredicateExpr,
  dialect: SqlDialectKind,
  booleanMode: BooleanStorageMode,
  bind: (value: unknown) => string,
): string {
  switch (expr.kind) {
    case 'const':
      return expr.value ? '1 = 1' : '1 = 0';
    case 'not':
      return `NOT (${compilePredicate(expr.expr, dialect, booleanMode, bind)})`;
    case 'and':
      return `(${compilePredicate(expr.left, dialect, booleanMode, bind)} AND ${compilePredicate(expr.right, dialect, booleanMode, bind)})`;
    case 'or':
      return `(${compilePredicate(expr.left, dialect, booleanMode, bind)} OR ${compilePredicate(expr.right, dialect, booleanMode, bind)})`;
    case 'compare':
      return compileComparison(expr, dialect, booleanMode, bind);
  }
}

function compileProjection(spec: ProjectionSpec): string {
  const alias = quoteIdent(spec.alias);
  if (spec.kind === 'column') {
    const col = quoteIdent(spec.column ?? spec.alias);
    return col === alias ? col : `${col} AS ${alias}`;
  }
  const fn = (spec.aggregate ?? 'count').toUpperCase();
  const target = spec.column === undefined ? '*' : quoteIdent(spec.column);
  return `${fn}(${target}) AS ${alias}`;
}

/** Compile a QueryPlanIR into safe, parameterized SQL for SQLite or PostgreSQL. */
export function compileQueryPlan(
  ir: QueryPlanIR,
  dialect: SqlDialectKind,
  options?: CompileOptions,
): CompiledSql {
  if (dialect !== SqlDialect.Sqlite && dialect !== SqlDialect.Postgres) {
    throw new TypeError(QUERYABLE_MESSAGES.unsupportedDialect(String(dialect)));
  }
  const booleanMode: BooleanStorageMode =
    options?.booleanMode ?? (dialect === SqlDialect.Sqlite ? BooleanMode.Integer : BooleanMode.Native);
  const params: unknown[] = [];
  const bind = (value: unknown): string => {
    params.push(value);
    return dialect === SqlDialect.Postgres ? `$${String(params.length)}` : '?';
  };

  const distinctSql = ir.distinct ? 'DISTINCT ' : '';
  const selectSql =
    ir.select === undefined || ir.select.length === 0
      ? '*'
      : ir.select.map((p) => compileProjection(p)).join(', ');

  let sql = `SELECT ${distinctSql}${selectSql} FROM ${quoteIdent(ir.table)}`;

  if (ir.where !== undefined) {
    sql += ` WHERE ${compilePredicate(ir.where, dialect, booleanMode, bind)}`;
  }

  if (ir.groupBy !== undefined && ir.groupBy.length > 0) {
    sql += ` GROUP BY ${ir.groupBy.map((c) => quoteIdent(c)).join(', ')}`;
  }

  if (ir.orderBy.length > 0) {
    const orderSql = ir.orderBy
      .map((o) => `${quoteIdent(o.column)} ${o.direction === 'desc' ? 'DESC' : 'ASC'}`)
      .join(', ');
    sql += ` ORDER BY ${orderSql}`;
  }

  if (ir.limit !== undefined) {
    sql += ` LIMIT ${bind(ir.limit)}`;
    if (ir.offset !== undefined) {
      sql += ` OFFSET ${bind(ir.offset)}`;
    }
  } else if (ir.offset !== undefined) {
    if (dialect === SqlDialect.Sqlite) {
      // SQLite requires LIMIT -1 when OFFSET is specified without a limit.
      sql += ` LIMIT -1 OFFSET ${bind(ir.offset)}`;
    } else {
      sql += ` OFFSET ${bind(ir.offset)}`;
    }
  }

  return { sql, params, dialect };
}
