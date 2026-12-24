/**
 * Typed Column Proxy AST builder (zero Function.prototype.toString() parsing,
 * full lexical closure capture as bound SQL parameters).
 */

import { AggregateOp, ExprOp, IDENTIFIER_REGEX, QUERYABLE_MESSAGES } from './config.ts';
import type {
  AggregateBuilder,
  AggregateKind,
  BoolExpr,
  ColumnExpr,
  ColumnProxy,
  PredicateExpr,
} from './contracts.ts';

const BOOL_EXPR_NODE = Symbol('nodelinq.queryable.boolExpr');
const COLUMN_EXPR_NAME = Symbol('nodelinq.queryable.columnName');
const AGGREGATE_SPEC = Symbol('nodelinq.queryable.aggregateSpec');

interface TaggedBoolExpr extends BoolExpr {
  readonly [BOOL_EXPR_NODE]: PredicateExpr;
}

interface TaggedColumnExpr<V> extends ColumnExpr<V> {
  readonly [COLUMN_EXPR_NAME]: string;
}

interface AggregateDescriptor {
  readonly kind: AggregateKind;
  readonly column: string | undefined;
}

/** Validate that a table, column, or alias identifier is strictly safe for SQL quoting. */
export function assertSafeIdentifier(value: string): string {
  if (typeof value !== 'string' || !IDENTIFIER_REGEX.test(value)) {
    throw new TypeError(QUERYABLE_MESSAGES.invalidIdentifier(String(value)));
  }
  return value;
}

/** Reject NaN and +/-Infinity in bound numeric SQL parameters. */
export function assertFiniteParam(value: unknown): unknown {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new RangeError(QUERYABLE_MESSAGES.nonFiniteParam(value));
  }
  return value;
}

/** Validate skip/take counts as non-negative safe integers. */
export function assertSafeNonNegativeInt(value: number, label: 'skip' | 'take'): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(QUERYABLE_MESSAGES.invalidLimitOffset(label));
  }
  return value;
}

/** Wrap a PredicateExpr AST node in an immutable fluent BoolExpr. */
export function createBoolExpr(expr: PredicateExpr): BoolExpr {
  const obj: TaggedBoolExpr = {
    [BOOL_EXPR_NODE]: expr,
    and(other: BoolExpr): BoolExpr {
      return createBoolExpr({ kind: 'and', left: expr, right: unwrapBoolExpr(other) });
    },
    or(other: BoolExpr): BoolExpr {
      return createBoolExpr({ kind: 'or', left: expr, right: unwrapBoolExpr(other) });
    },
    not(): BoolExpr {
      return createBoolExpr({ kind: 'not', expr });
    },
  };
  return Object.freeze(obj);
}

/** Extract the underlying PredicateExpr AST node from a BoolExpr. */
export function unwrapBoolExpr(value: unknown): PredicateExpr {
  if (typeof value !== 'object' || value === null || !(BOOL_EXPR_NODE in value)) {
    throw new TypeError(QUERYABLE_MESSAGES.invalidBoolExpr);
  }
  return (value as TaggedBoolExpr)[BOOL_EXPR_NODE];
}

/** Extract the validated SQL column name from a ColumnExpr. */
export function unwrapColumnName(value: unknown): string {
  if (typeof value !== 'object' || value === null || !(COLUMN_EXPR_NAME in value)) {
    throw new TypeError(QUERYABLE_MESSAGES.invalidColumnExpr);
  }
  return (value as TaggedColumnExpr<unknown>)[COLUMN_EXPR_NAME];
}

/** Extract an aggregate descriptor if produced by AggregateBuilder, otherwise undefined. */
export function unwrapAggregateSpec(value: unknown): AggregateDescriptor | undefined {
  if (typeof value === 'object' && value !== null && AGGREGATE_SPEC in value) {
    return (value as { readonly [AGGREGATE_SPEC]: AggregateDescriptor })[AGGREGATE_SPEC];
  }
  return undefined;
}

/** Build a ColumnExpr bound to a validated SQL column name. */
export function createColumnExpr<V>(columnName: string): ColumnExpr<V> {
  const safeName = assertSafeIdentifier(columnName);
  const expr: TaggedColumnExpr<V> = {
    [COLUMN_EXPR_NAME]: safeName,
    eq(value: V | null): BoolExpr {
      if (value === null) {
        return createBoolExpr({ kind: 'compare', column: safeName, op: ExprOp.IsNull });
      }
      return createBoolExpr({ kind: 'compare', column: safeName, op: ExprOp.Eq, value: assertFiniteParam(value) });
    },
    neq(value: V | null): BoolExpr {
      if (value === null) {
        return createBoolExpr({ kind: 'compare', column: safeName, op: ExprOp.IsNotNull });
      }
      return createBoolExpr({ kind: 'compare', column: safeName, op: ExprOp.Neq, value: assertFiniteParam(value) });
    },
    gt(value: Exclude<V, null | undefined>): BoolExpr {
      return createBoolExpr({ kind: 'compare', column: safeName, op: ExprOp.Gt, value: assertFiniteParam(value) });
    },
    gte(value: Exclude<V, null | undefined>): BoolExpr {
      return createBoolExpr({ kind: 'compare', column: safeName, op: ExprOp.Gte, value: assertFiniteParam(value) });
    },
    lt(value: Exclude<V, null | undefined>): BoolExpr {
      return createBoolExpr({ kind: 'compare', column: safeName, op: ExprOp.Lt, value: assertFiniteParam(value) });
    },
    lte(value: Exclude<V, null | undefined>): BoolExpr {
      return createBoolExpr({ kind: 'compare', column: safeName, op: ExprOp.Lte, value: assertFiniteParam(value) });
    },
    in(values: readonly Exclude<V, null | undefined>[]): BoolExpr {
      if (values.length === 0) {
        return createBoolExpr({ kind: 'const', value: false });
      }
      return createBoolExpr({
        kind: 'compare',
        column: safeName,
        op: ExprOp.In,
        values: values.map((v) => assertFiniteParam(v)),
      });
    },
    notIn(values: readonly Exclude<V, null | undefined>[]): BoolExpr {
      if (values.length === 0) {
        return createBoolExpr({ kind: 'const', value: true });
      }
      return createBoolExpr({
        kind: 'compare',
        column: safeName,
        op: ExprOp.NotIn,
        values: values.map((v) => assertFiniteParam(v)),
      });
    },
    between(low: Exclude<V, null | undefined>, high: Exclude<V, null | undefined>): BoolExpr {
      return createBoolExpr({
        kind: 'compare',
        column: safeName,
        op: ExprOp.Between,
        value: assertFiniteParam(low),
        high: assertFiniteParam(high),
      });
    },
    like(pattern: string): BoolExpr {
      return createBoolExpr({ kind: 'compare', column: safeName, op: ExprOp.Like, value: pattern });
    },
    ilike(pattern: string): BoolExpr {
      return createBoolExpr({ kind: 'compare', column: safeName, op: ExprOp.Ilike, value: pattern });
    },
    isNull(): BoolExpr {
      return createBoolExpr({ kind: 'compare', column: safeName, op: ExprOp.IsNull });
    },
    isNotNull(): BoolExpr {
      return createBoolExpr({ kind: 'compare', column: safeName, op: ExprOp.IsNotNull });
    },
  };
  return Object.freeze(expr);
}

/** Create a dynamic ColumnProxy that returns validated ColumnExpr instances per property name. */
export function createColumnProxy<T extends object>(): ColumnProxy<T> {
  const cache = new Map<string, ColumnExpr<unknown>>();
  return new Proxy(Object.create(null) as ColumnProxy<T>, {
    get(_target, prop): unknown {
      if (typeof prop !== 'string') {
        return undefined;
      }
      let col = cache.get(prop);
      if (col === undefined) {
        col = createColumnExpr<unknown>(prop);
        cache.set(prop, col);
      }
      return col;
    },
  });
}

/** Create an AggregateBuilder returning tagged descriptors for .aggregate(). */
export function createAggregateBuilder(): AggregateBuilder {
  const make = (kind: AggregateKind, column: ColumnExpr<unknown> | undefined): unknown =>
    Object.freeze({
      [AGGREGATE_SPEC]: {
        kind,
        column: column === undefined ? undefined : unwrapColumnName(column),
      },
    });
  return Object.freeze({
    count: <V = unknown>(column?: ColumnExpr<V>) => make(AggregateOp.Count, column) as number,
    sum: (column: ColumnExpr<number> | ColumnExpr<number | null>) => make(AggregateOp.Sum, column) as number,
    min: <V extends number | string | Date>(column: ColumnExpr<V> | ColumnExpr<V | null>) =>
      make(AggregateOp.Min, column) as V | null,
    max: <V extends number | string | Date>(column: ColumnExpr<V> | ColumnExpr<V | null>) =>
      make(AggregateOp.Max, column) as V | null,
    avg: (column: ColumnExpr<number> | ColumnExpr<number | null>) => make(AggregateOp.Avg, column) as number | null,
  }) as unknown as AggregateBuilder;
}
