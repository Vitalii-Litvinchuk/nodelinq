/**
 * Public entry point for @nodelinq/live.
 * Zero global prototype mutations, zero deep Proxy magic, deterministic disposal.
 */

export type * from './contracts.ts';
export { DeltaKind, OrderDir } from './config.ts';
export { createLiveCollection, createLiveParam } from './live-collection.ts';
