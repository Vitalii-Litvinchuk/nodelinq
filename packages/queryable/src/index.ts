/**
 * Public entry point for @nodelinq/queryable.
 * Zero native dependencies, zero global prototype mutations.
 */

export type * from './contracts.ts';
export { AggregateOp, BooleanMode, ExprOp, OrderDir, SqlDialect } from './config.ts';
export { assertSafeIdentifier } from './expr-proxy.ts';
export { compileQueryPlan } from './sql-compiler.ts';
export { queryable } from './queryable.ts';
