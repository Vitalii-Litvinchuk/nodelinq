/**
 * Pure TypeScript contracts for @nodelinq/queryable (zero runtime emissions).
 */

/** Supported SQL compilation dialects. */
export type SqlDialectKind = 'sqlite' | 'postgres';

/** Controls how JavaScript boolean parameters are bound to SQL. */
export type BooleanStorageMode = 'integer' | 'native';

/** Leaf comparison operators representable in the QueryPlan IR. */
export type ExprOperator =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'in'
  | 'notIn'
  | 'between'
  | 'like'
  | 'ilike'
  | 'isNull'
  | 'isNotNull';

/** Supported SQL aggregate functions. */
export type AggregateKind = 'count' | 'sum' | 'min' | 'max' | 'avg';

/** Sort direction for ORDER BY clauses. */
export type OrderDirection = 'asc' | 'desc';

/** AST node representing a boolean SQL WHERE predicate. */
export type PredicateExpr =
  | { readonly kind: 'const'; readonly value: boolean }
  | { readonly kind: 'not'; readonly expr: PredicateExpr }
  | { readonly kind: 'and'; readonly left: PredicateExpr; readonly right: PredicateExpr }
  | { readonly kind: 'or'; readonly left: PredicateExpr; readonly right: PredicateExpr }
  | {
      readonly kind: 'compare';
      readonly column: string;
      readonly op: ExprOperator;
      readonly value?: unknown;
      readonly values?: readonly unknown[];
      readonly high?: unknown;
    };

/** One ORDER BY item. */
export interface OrderBySpec {
  readonly column: string;
  readonly direction: OrderDirection;
}

/** One SELECT projection item (plain column or aggregate). */
export interface ProjectionSpec {
  readonly alias: string;
  readonly kind: 'column' | 'aggregate';
  readonly column?: string;
  readonly aggregate?: AggregateKind;
}

/** Immutable SQL query plan intermediate representation. */
export interface QueryPlanIR {
  readonly table: string;
  readonly where: PredicateExpr | undefined;
  readonly select: readonly ProjectionSpec[] | undefined;
  readonly distinct: boolean;
  readonly groupBy: readonly string[] | undefined;
  readonly orderBy: readonly OrderBySpec[];
  readonly limit: number | undefined;
  readonly offset: number | undefined;
}

/** Parameterized SQL compilation result. */
export interface CompiledSql {
  readonly sql: string;
  readonly params: readonly unknown[];
  readonly dialect: SqlDialectKind;
}

/** Optional SQL compilation settings. */
export interface CompileOptions {
  readonly booleanMode?: BooleanStorageMode;
}

/** Immutable boolean expression builder supporting logical composition. */
export interface BoolExpr {
  and(other: BoolExpr): BoolExpr;
  or(other: BoolExpr): BoolExpr;
  not(): BoolExpr;
}

/** Typed column expression exposing SQL-pushdownable predicate methods. */
export interface ColumnExpr<V> {
  eq(value: V | null): BoolExpr;
  neq(value: V | null): BoolExpr;
  gt(value: Exclude<V, null | undefined>): BoolExpr;
  gte(value: Exclude<V, null | undefined>): BoolExpr;
  lt(value: Exclude<V, null | undefined>): BoolExpr;
  lte(value: Exclude<V, null | undefined>): BoolExpr;
  in(values: readonly Exclude<V, null | undefined>[]): BoolExpr;
  notIn(values: readonly Exclude<V, null | undefined>[]): BoolExpr;
  between(low: Exclude<V, null | undefined>, high: Exclude<V, null | undefined>): BoolExpr;
  like(pattern: string): BoolExpr;
  ilike(pattern: string): BoolExpr;
  isNull(): BoolExpr;
  isNotNull(): BoolExpr;
}

/** Typed column proxy mapping every field of T to its ColumnExpr. */
export type ColumnProxy<T extends object> = {
  readonly [K in keyof T & string]: ColumnExpr<T[K]>;
};

/** Helper exposed inside .aggregate((row, agg) => ({ ... })). */
export interface AggregateBuilder {
  count<V = unknown>(column?: ColumnExpr<V>): number;
  sum(column: ColumnExpr<number> | ColumnExpr<number | null>): number;
  min<V extends number | string | Date>(column: ColumnExpr<V> | ColumnExpr<V | null>): V | null;
  max<V extends number | string | Date>(column: ColumnExpr<V> | ColumnExpr<V | null>): V | null;
  avg(column: ColumnExpr<number> | ColumnExpr<number | null>): number | null;
}

/** Shape of an object returned by .select(...) or .aggregate(...). */
export type AggregateOutput<TResult> = {
  readonly [K in keyof TResult]: TResult[K] extends ColumnExpr<infer V> ? V : TResult[K];
};

/** Base record constraint for SQL rows. */
export type RawQueryResultRow = Record<string, unknown>;

/** Immutable, type-safe SQL pushdown queryable plan. */
export interface Queryable<T extends object, TResult extends object = T> {
  where(predicate: (row: ColumnProxy<T>) => BoolExpr): Queryable<T, TResult>;
  select<S extends Record<string, ColumnExpr<unknown>>>(
    selector: (row: ColumnProxy<T>) => S,
  ): Queryable<T, { readonly [K in keyof S]: S[K] extends ColumnExpr<infer V> ? V : unknown }>;
  distinct(): Queryable<T, TResult>;
  orderBy<V>(selector: (row: ColumnProxy<TResult>) => ColumnExpr<V>): OrderedQueryable<T, TResult>;
  orderByDescending<V>(selector: (row: ColumnProxy<TResult>) => ColumnExpr<V>): OrderedQueryable<T, TResult>;
  skip(count: number): Queryable<T, TResult>;
  take(count: number): Queryable<T, TResult>;
  groupBy(selector: (row: ColumnProxy<T>) => readonly ColumnExpr<unknown>[]): GroupedQueryable<T>;
  toSql(dialect: SqlDialectKind, options?: CompileOptions): CompiledSql;
  toIR(): QueryPlanIR;
}

/** Queryable after an initial ORDER BY clause, enabling secondary sorting. */
export interface OrderedQueryable<T extends object, TResult extends object = T>
  extends Queryable<T, TResult> {
  thenBy<V>(selector: (row: ColumnProxy<TResult>) => ColumnExpr<V>): OrderedQueryable<T, TResult>;
  thenByDescending<V>(selector: (row: ColumnProxy<TResult>) => ColumnExpr<V>): OrderedQueryable<T, TResult>;
}

/** Queryable after GROUP BY, requiring .aggregate() to define grouped projections. */
export interface GroupedQueryable<T extends object> {
  aggregate<S extends Record<string, unknown>>(
    selector: (row: ColumnProxy<T>, agg: AggregateBuilder) => S,
  ): Queryable<T, AggregateOutput<S>>;
}
