/**
 * Closed-set constants (erasableSyntaxOnly-safe) and English error catalog for @nodelinq/queryable.
 */

/** Supported SQL compilation dialects. */
export const SqlDialect = {
  Sqlite: 'sqlite',
  Postgres: 'postgres',
} as const;

/** Boolean parameter binding mode. */
export const BooleanMode = {
  Integer: 'integer',
  Native: 'native',
} as const;

/** Comparison operator names used inside PredicateExpr AST nodes. */
export const ExprOp = {
  Eq: 'eq',
  Neq: 'neq',
  Gt: 'gt',
  Gte: 'gte',
  Lt: 'lt',
  Lte: 'lte',
  In: 'in',
  NotIn: 'notIn',
  Between: 'between',
  Like: 'like',
  Ilike: 'ilike',
  IsNull: 'isNull',
  IsNotNull: 'isNotNull',
} as const;

/** Aggregate operator names used inside ProjectionSpec nodes. */
export const AggregateOp = {
  Count: 'count',
  Sum: 'sum',
  Min: 'min',
  Max: 'max',
  Avg: 'avg',
} as const;

/** Sort directions. */
export const OrderDir = {
  Asc: 'asc',
  Desc: 'desc',
} as const;

/** Strict allowlist regex for SQL table names, column names, and aliases. */
export const IDENTIFIER_REGEX = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** English error message catalog. */
export const QUERYABLE_MESSAGES = Object.freeze({
  invalidIdentifier: (value: string): string =>
    `Unsafe SQL identifier "${value}". Identifiers must match ${String(IDENTIFIER_REGEX)}.`,
  nonFiniteParam: (value: number): string =>
    `SQL parameter must be a finite number, but received ${String(value)}.`,
  invalidLimitOffset: (kind: string): string =>
    `${kind} count must be a non-negative safe integer.`,
  invalidBoolExpr: 'Predicate callback must return a BoolExpr produced by column expression methods.',
  invalidColumnExpr: 'Selector callback must return a ColumnExpr from the queryable row proxy.',
  invalidAggregateExpr: (alias: string): string =>
    `Projection field "${alias}" must be a ColumnExpr or an aggregate returned by agg.*().`,
  emptyGroupBy: 'groupBy() requires at least one column.',
  unsupportedDialect: (dialect: string): string =>
    `Unsupported SQL dialect "${dialect}". Expected "sqlite" or "postgres".`,
  unsupportedOperator: (op: string): string =>
    `Unsupported SQL expression operator "${op}".`,
});
