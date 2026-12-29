/**
 * ESLint v9+ / v10 (Flat Config) and Oxlint JS Plugin entry point for @nodelinq/eslint-plugin.
 */

import {
  channelRequireCompleteRule,
  dataflowFilteredLinkNullTargetRule,
  periodicTimerRequireSignalRule,
  resiliencePipelineOrderRule,
} from './async-primitives-rules.ts';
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
import { noEscapedUsingRule, noFloatingDisposableRule } from './resource-rules.ts';
import { noNullProtoHotPathRule, preferSubpathImportRule } from './subpath-rules.ts';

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
    'prefer-subpath-import': preferSubpathImportRule,
    'no-null-proto-hot-path': noNullProtoHotPathRule,
    'no-escaped-using': noEscapedUsingRule,
    'no-floating-disposable': noFloatingDisposableRule,
    'periodictimer-require-signal': periodicTimerRequireSignalRule,
    'channel-require-complete': channelRequireCompleteRule,
    'resilience-pipeline-order': resiliencePipelineOrderRule,
    'dataflow-filtered-link-null-target': dataflowFilteredLinkNullTargetRule,
  },
  configs: {
    recommended: {
      plugins: {} as Record<string, unknown>,
      rules: {
        '@nodelinq/lossy-integer-conversion': 'warn' as const,
        '@nodelinq/lossy-float-conversion': 'warn' as const,
        '@nodelinq/prefer-subpath-import': 'warn' as const,
        '@nodelinq/no-escaped-using': 'error' as const,
        '@nodelinq/periodictimer-require-signal': 'warn' as const,
        '@nodelinq/channel-require-complete': 'warn' as const,
        '@nodelinq/resilience-pipeline-order': 'warn' as const,
        '@nodelinq/dataflow-filtered-link-null-target': 'warn' as const,
      },
    },
    strict: {
      plugins: {} as Record<string, unknown>,
      rules: {
        '@nodelinq/lossy-integer-conversion': 'error' as const,
        '@nodelinq/lossy-float-conversion': 'error' as const,
        '@nodelinq/prefer-subpath-import': 'error' as const,
        '@nodelinq/no-null-proto-hot-path': 'error' as const,
        '@nodelinq/no-escaped-using': 'error' as const,
        '@nodelinq/periodictimer-require-signal': 'error' as const,
        '@nodelinq/channel-require-complete': 'error' as const,
        '@nodelinq/resilience-pipeline-order': 'error' as const,
        '@nodelinq/dataflow-filtered-link-null-target': 'error' as const,
      },
    },
    'strict-type-checked': {
      plugins: {} as Record<string, unknown>,
      rules: {
        '@nodelinq/lossy-integer-conversion': 'error' as const,
        '@nodelinq/lossy-float-conversion': 'error' as const,
        '@nodelinq/prefer-subpath-import': 'error' as const,
        '@nodelinq/no-null-proto-hot-path': 'error' as const,
        '@nodelinq/no-escaped-using': 'error' as const,
        '@nodelinq/no-floating-disposable': 'error' as const,
        '@nodelinq/periodictimer-require-signal': 'error' as const,
        '@nodelinq/channel-require-complete': 'error' as const,
        '@nodelinq/resilience-pipeline-order': 'error' as const,
        '@nodelinq/dataflow-filtered-link-null-target': 'error' as const,
      },
    },
    'tree-shaking': {
      plugins: {} as Record<string, unknown>,
      rules: {
        '@nodelinq/prefer-subpath-import': 'error' as const,
        '@nodelinq/no-null-proto-hot-path': 'error' as const,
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
plugin.configs['strict-type-checked'].plugins['@nodelinq'] = plugin;
plugin.configs['tree-shaking'].plugins['@nodelinq'] = plugin;
plugin.configs.grid.plugins['@nodelinq'] = plugin;

export default plugin;
