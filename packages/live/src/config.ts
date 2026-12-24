/**
 * Closed-set constants and English diagnostics for @nodelinq/live.
 */

/** Atomic collection delta kinds. */
export const DeltaKind = {
  Insert: 'insert',
  Update: 'update',
  Delete: 'delete',
} as const;

/** Sort directions. */
export const OrderDir = {
  Asc: 'asc',
  Desc: 'desc',
} as const;

/** Index tuning constants. */
export const LIVE_CONFIG = Object.freeze({
  btreeMaxKeys: 64,
});

/** English error messages for @nodelinq/live. */
export const LIVE_MESSAGES = Object.freeze({
  invalidKeyFn: 'createLiveCollection() requires a key selector function.',
  invalidSkipTake: (label: string): string =>
    `${label} count must be a non-negative safe integer.`,
  invalidParam: 'withParam() requires a valid LiveParam created by createLiveParam().',
});
