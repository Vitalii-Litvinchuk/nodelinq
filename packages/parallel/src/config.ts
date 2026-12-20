/**
 * Configuration constants and English diagnostics for @nodelinq/parallel.
 */

/** Runtime defaults for the lazy worker_threads pool and execution thresholds. */
export const PARALLEL_CONFIG = Object.freeze({
  defaultMinElementsThreshold: 10_000,
  defaultIdleTimeoutMs: 30_000,
  defaultChunkSize: 4096,
  warningCodeFallback: 'NODELINQ_PARALLEL_FALLBACK',
});

/** Public English error and warning messages for @nodelinq/parallel. */
export const PARALLEL_MESSAGES = Object.freeze({
  nullOrUndefinedSource: 'Parallel source collection cannot be null or undefined.',
  unsupportedSource: 'Value is not a supported Array, TypedArray, Buffer, or Iterable source.',
  nativeOrBoundFn:
    'Cannot serialize a native or bound function for worker_threads. Pass an inline arrow or regular function that reads external state from the explicit `env` argument.',
  codeGenUnavailable:
    'Dynamic code generation is disabled (--disallow-code-generation-from-strings). Falling back to single-threaded execution.',
  codeGenUnavailableThrow:
    'Dynamic code generation is disabled (--disallow-code-generation-from-strings) and fallbackMode is set to "throw".',
  workerExecutionError: (detail: string): string =>
    `Parallel worker execution failed: ${detail}. Remember that worker functions cannot capture outer closures; pass external variables via env.`,
});
