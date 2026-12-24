/**
 * Immutable Queryable composition root building QueryPlanIR cleanly.
 */

import { OrderDir, QUERYABLE_MESSAGES } from './config.ts';
import type {
  AggregateBuilder,
  AggregateOutput,
  BoolExpr,
  ColumnExpr,
  ColumnProxy,
  CompiledSql,
  CompileOptions,
  GroupedQueryable,
  OrderDirection,
  OrderedQueryable,
  PredicateExpr,
  ProjectionSpec,
  Queryable,
  QueryPlanIR,
  SqlDialectKind,
} from './contracts.ts';
import {
  assertSafeIdentifier,
  assertSafeNonNegativeInt,
  createAggregateBuilder,
  createColumnProxy,
  unwrapAggregateSpec,
  unwrapBoolExpr,
  unwrapColumnName,
} from './expr-proxy.ts';
import { compileQueryPlan } from './sql-compiler.ts';

function combineWhere(existing: PredicateExpr | undefined, next: PredicateExpr): PredicateExpr {
  return existing === undefined ? next : { kind: 'and', left: existing, right: next };
}

function validateProjectionAlias(alias: string): string {
  return assertSafeIdentifier(alias);
}

function validateOrderInput<T extends object, V>(selector: (row: ColumnProxy<T>) => ColumnExpr<V>): string {
  const proxy = createColumnProxy<T>();
  return unwrapColumnName(selector(proxy));
}

/** Immutable Queryable implementation supporting chaining, ordering, and grouping. */
export class QueryableImpl<T extends object, TResult extends object = T>
  implements OrderedQueryable<T, TResult>, GroupedQueryable<T>
{
  private readonly ir: QueryPlanIR;

  constructor(ir: QueryPlanIR) {
    this.ir = Object.freeze({
      ...ir,
      orderBy: Object.freeze([...ir.orderBy]),
      ...(ir.select ? { select: Object.freeze([...ir.select]) } : {}),
      ...(ir.groupBy ? { groupBy: Object.freeze([...ir.groupBy]) } : {}),
    });
  }

  where(predicate: (row: ColumnProxy<T>) => BoolExpr): Queryable<T, TResult> {
    const expr = unwrapBoolExpr(predicate(createColumnProxy<T>()));
    return new QueryableImpl<T, TResult>({
      ...this.ir,
      where: combineWhere(this.ir.where, expr),
    });
  }

  select<S extends Record<string, ColumnExpr<unknown>>>(
    selector: (row: ColumnProxy<T>) => S,
  ): Queryable<T, { readonly [K in keyof S]: S[K] extends ColumnExpr<infer V> ? V : unknown }> {
    const shape = selector(createColumnProxy<T>());
    const select: ProjectionSpec[] = [];
    for (const [alias, expr] of Object.entries(shape)) {
      select.push({
        alias: validateProjectionAlias(alias),
        kind: 'column',
        column: unwrapColumnName(expr),
      });
    }
    return new QueryableImpl({
      ...this.ir,
      select,
    });
  }

  distinct(): Queryable<T, TResult> {
    return new QueryableImpl<T, TResult>({ ...this.ir, distinct: true });
  }

  private withOrder(
    selector: (row: ColumnProxy<TResult>) => ColumnExpr<unknown>,
    direction: OrderDirection,
    replace: boolean,
  ): OrderedQueryable<T, TResult> {
    const column = validateOrderInput(selector);
    const nextOrder = replace
      ? [{ column, direction }]
      : [...this.ir.orderBy, { column, direction }];
    return new QueryableImpl<T, TResult>({ ...this.ir, orderBy: nextOrder });
  }

  orderBy<V>(selector: (row: ColumnProxy<TResult>) => ColumnExpr<V>): OrderedQueryable<T, TResult> {
    return this.withOrder(selector as (row: ColumnProxy<TResult>) => ColumnExpr<unknown>, OrderDir.Asc, true);
  }

  orderByDescending<V>(selector: (row: ColumnProxy<TResult>) => ColumnExpr<V>): OrderedQueryable<T, TResult> {
    return this.withOrder(selector as (row: ColumnProxy<TResult>) => ColumnExpr<unknown>, OrderDir.Desc, true);
  }

  thenBy<V>(selector: (row: ColumnProxy<TResult>) => ColumnExpr<V>): OrderedQueryable<T, TResult> {
    return this.withOrder(selector as (row: ColumnProxy<TResult>) => ColumnExpr<unknown>, OrderDir.Asc, false);
  }

  thenByDescending<V>(selector: (row: ColumnProxy<TResult>) => ColumnExpr<V>): OrderedQueryable<T, TResult> {
    return this.withOrder(selector as (row: ColumnProxy<TResult>) => ColumnExpr<unknown>, OrderDir.Desc, false);
  }

  skip(count: number): Queryable<T, TResult> {
    return new QueryableImpl<T, TResult>({
      ...this.ir,
      offset: assertSafeNonNegativeInt(count, 'skip'),
    });
  }

  take(count: number): Queryable<T, TResult> {
    return new QueryableImpl<T, TResult>({
      ...this.ir,
      limit: assertSafeNonNegativeInt(count, 'take'),
    });
  }

  groupBy(selector: (row: ColumnProxy<T>) => readonly ColumnExpr<unknown>[]): GroupedQueryable<T> {
    const cols = selector(createColumnProxy<T>());
    if (!Array.isArray(cols) || cols.length === 0) {
      throw new RangeError(QUERYABLE_MESSAGES.emptyGroupBy);
    }
    return new QueryableImpl<T, TResult>({
      ...this.ir,
      groupBy: cols.map((c) => unwrapColumnName(c)),
    });
  }

  aggregate<S extends Record<string, unknown>>(
    selector: (row: ColumnProxy<T>, agg: AggregateBuilder) => S,
  ): Queryable<T, AggregateOutput<S>> {
    const shape = selector(createColumnProxy<T>(), createAggregateBuilder());
    const select: ProjectionSpec[] = [];
    for (const [alias, rawExpr] of Object.entries(shape)) {
      const safeAlias = validateProjectionAlias(alias);
      const agg = unwrapAggregateSpec(rawExpr);
      if (agg !== undefined) {
        select.push({
          alias: safeAlias,
          kind: 'aggregate',
          aggregate: agg.kind,
          ...(agg.column !== undefined ? { column: agg.column } : {}),
        });
        continue;
      }
      try {
        const col = unwrapColumnName(rawExpr);
        select.push({ alias: safeAlias, kind: 'column', column: col });
      } catch {
        throw new TypeError(QUERYABLE_MESSAGES.invalidAggregateExpr(safeAlias));
      }
    }
    return new QueryableImpl({
      ...this.ir,
      select,
    });
  }

  toSql(dialect: SqlDialectKind, options?: CompileOptions): CompiledSql {
    return compileQueryPlan(this.ir, dialect, options);
  }

  toIR(): QueryPlanIR {
    return this.ir;
  }
}

/** Create a typed, immutable SQL pushdown queryable plan for the given table. */
export function queryable<T extends object>(table: string): Queryable<T, T> {
  return new QueryableImpl<T, T>({
    table: assertSafeIdentifier(table),
    where: undefined,
    select: undefined,
    distinct: false,
    groupBy: undefined,
    orderBy: [],
    limit: undefined,
    offset: undefined,
  });
}
