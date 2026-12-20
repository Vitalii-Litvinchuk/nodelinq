/**
 * ESLint v9+ (Flat Config) and Oxlint JS Plugin entry point for @nodelinq/eslint-plugin.
 */

import { lossyIntegerConversionRule } from './lossy-integer-conversion.ts';

/** Plugin object exposing rules and flat config presets. */
export const plugin = {
  meta: {
    name: '@nodelinq/eslint-plugin',
    version: '0.1.0',
  },
  rules: {
    'lossy-integer-conversion': lossyIntegerConversionRule,
  },
  configs: {
    recommended: {
      plugins: {} as Record<string, unknown>,
      rules: {
        '@nodelinq/lossy-integer-conversion': 'warn' as const,
      },
    },
    strict: {
      plugins: {} as Record<string, unknown>,
      rules: {
        '@nodelinq/lossy-integer-conversion': 'error' as const,
      },
    },
  },
};

plugin.configs.recommended.plugins['@nodelinq'] = plugin;
plugin.configs.strict.plugins['@nodelinq'] = plugin;

export default plugin;
