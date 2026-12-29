/**
 * ESLint v9+ / v10 (Flat Config) and Oxlint JS Plugin entry point for @nodelinq/eslint-plugin.
 */

import {
  diContractSealedOutputRule,
  noBrandForgeryRule,
  pipelineStageOrderRule,
  requireMandatoryStagesRule,
} from './grid-pipeline-rules.ts';
import {
  noDirectStoreBypassRule,
  noMutationInRenderCallbackRule,
  noUnsafeClipboardHtmlRule,
  noUnwrappedProxyInLinqRule,
} from './grid-safety-rules.ts';
import { lossyFloatConversionRule } from './lossy-float-conversion.ts';
import { lossyIntegerConversionRule } from './lossy-integer-conversion.ts';

/** Plugin object exposing core & grid rules plus flat config presets. */
export const plugin = {
  meta: {
    name: '@nodelinq/eslint-plugin',
    version: '0.4.0',
  },
  rules: {
    'lossy-integer-conversion': lossyIntegerConversionRule,
    'lossy-float-conversion': lossyFloatConversionRule,
    'pipeline-stage-order': pipelineStageOrderRule,
    'require-mandatory-stages': requireMandatoryStagesRule,
    'no-brand-forgery': noBrandForgeryRule,
    'di-contract-sealed-output': diContractSealedOutputRule,
    'no-mutation-in-render-callback': noMutationInRenderCallbackRule,
    'no-direct-store-bypass': noDirectStoreBypassRule,
    'no-unsafe-clipboard-html': noUnsafeClipboardHtmlRule,
    'no-unwrapped-proxy-in-linq': noUnwrappedProxyInLinqRule,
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
    grid: {
      plugins: {} as Record<string, unknown>,
      rules: {
        '@nodelinq/pipeline-stage-order': 'error' as const,
        '@nodelinq/require-mandatory-stages': 'error' as const,
        '@nodelinq/no-brand-forgery': 'error' as const,
        '@nodelinq/di-contract-sealed-output': 'error' as const,
        '@nodelinq/no-mutation-in-render-callback': 'error' as const,
        '@nodelinq/no-direct-store-bypass': 'error' as const,
        '@nodelinq/no-unsafe-clipboard-html': 'error' as const,
        '@nodelinq/no-unwrapped-proxy-in-linq': 'warn' as const,
      },
    },
  },
};

plugin.configs.recommended.plugins['@nodelinq'] = plugin;
plugin.configs.strict.plugins['@nodelinq'] = plugin;
plugin.configs.grid.plugins['@nodelinq'] = plugin;

export default plugin;
