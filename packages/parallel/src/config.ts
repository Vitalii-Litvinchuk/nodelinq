/**
 * Configuration constants and English diagnostics for @nodelinq/parallel.
 */

/** Runtime defaults for the lazy worker_threads pool and execution thresholds. */
export const PARALLEL_CONFIG = Object.freeze({
  defaultMinElementsThreshold: 50_000,
  defaultIdleTimeoutMs: 30_000,
  defaultChunkSize: 4096,
  warningCodeFallback: 'NODELINQ_PARALLEL_FALLBACK',
});

/** Public English error and warning messages for @nodelinq/parallel. */
export const PARALLEL_MESSAGES = Object.freeze({
  nullOrUndefinedSource: 'Parallel source collection cannot be null or undefined.',
  unsupportedSource: 'Value is not a supported Array, TypedArray, Buffer, or Iterable source.',
  nativeOrBoundFn:
    'Cannot serialize a native or bound function for worker_threads. Pass an inline arrow or regular function that reads external state from the explicit `env` argument, or use whereModule/selectModule.',
  codeGenUnavailable:
    'Dynamic code generation is disabled (--disallow-code-generation-from-strings) and pipeline uses inline string callbacks. Falling back sequentially (use whereModule/selectModule for CSP-safe worker execution).',
  codeGenUnavailableThrow:
    'Dynamic code generation is disabled (--disallow-code-generation-from-strings) and fallbackMode is set to "throw". Use whereModule/selectModule for CSP-safe workers.',
  invalidModuleExport: (moduleUrl: string, exportName: string): string =>
    `Worker module "${moduleUrl}" does not export a callable function named "${exportName}".`,
  workerExecutionError: (detail: string): string =>
    `Parallel worker execution failed: ${detail}. Remember that worker callbacks cannot capture outer closures; pass external variables via withEnv({...}).`,
});
