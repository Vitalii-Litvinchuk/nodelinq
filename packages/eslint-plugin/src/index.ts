/**
 * ESLint v9+ (Flat Config) and Oxlint JS Plugin entry point for @nodelinq/eslint-plugin.
 */

import { lossyFloatConversionRule } from './lossy-float-conversion.ts';
import { lossyIntegerConversionRule } from './lossy-integer-conversion.ts';

/** Plugin object exposing rules and flat config presets. */
export const plugin = {
  meta: {
    name: '@nodelinq/eslint-plugin',
    version: '0.2.1',
  },
  rules: {
    'lossy-integer-conversion': lossyIntegerConversionRule,
    'lossy-float-conversion': lossyFloatConversionRule,
  },
  configs: {
    recommended: {
      plugins: {} as Record<string, unknown>,
      rules: {
        '@nodelinq/lossy-integer-conversion': 'warn' as const,
        '@nodelinq/lossy-float-conversion': 'warn' as const,
      },
    },
    strict: {
      plugins: {} as Record<string, unknown>,
      rules: {
        '@nodelinq/lossy-integer-conversion': 'error' as const,
        '@nodelinq/lossy-float-conversion': 'error' as const,
      },
    },
  },
};

plugin.configs.recommended.plugins['@nodelinq'] = plugin;
plugin.configs.strict.plugins['@nodelinq'] = plugin;

export default plugin;
