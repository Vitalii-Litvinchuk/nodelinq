/**
 * Configuration constants and English error catalog for @nodelinq/async.
 */

/** Runtime defaults and bridge metadata for @nodelinq/async. */
export const ASYNC_CONFIG = Object.freeze({
  version: '0.2.0',
  defaultBatchSize: 64,
  defaultConcurrency: 1,
  globalSymbolKey: 'nodelinq.async.bridge',
  asEnumerableName: 'asEnumerable',
  operatorName: '$',
  fallbackOperatorName: 'linq',
  warningCodeConflict: 'NODELINQ_ASYNC_BRIDGE_CONFLICT',
  envStrict: 'NODELINQ_STRICT',
  strictEnabledValue: '1',
});

/** Public English error and warning messages for @nodelinq/async. */
export const ASYNC_MESSAGES = Object.freeze({
  nullOrUndefinedSource: 'Async source collection cannot be null or undefined.',
  unsupportedSource: 'Value is not a supported AsyncIterable, Readable, or Iterable source.',
  sequenceConsumed: 'Cannot iterate a single-use AsyncIterator sequence more than once. Materialize it with .to(Array) if you need repeated passes.',
  emptySequence: 'Async sequence contains no elements.',
  invalidBatchSize: 'Batch size must be a positive integer greater than zero.',
  invalidConcurrency: 'Concurrency must be a positive integer greater than zero.',
  bridgeVersionMismatch: (existing: string, incoming: string): string =>
    `Cannot install @nodelinq/async bridge v${incoming}: version v${existing} is already installed on globalThis.`,
  bridgeConflict: (protoName: string, propName: string): string =>
    `Skipped installing "${propName}" on ${protoName}: a non-nodelinq property with that name already exists.`,
});
