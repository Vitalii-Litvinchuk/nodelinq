/**
 * Pure AST rules enforcing tree-shakeable subpath imports and V8 fast-property hygiene
 * (@nodelinq/eslint-plugin — 0 runtime dependencies).
 */

import type { LooseNode, SafetyRuleContext } from './grid-safety-rules.ts';

const CORE_SUBPATH_MAP: Readonly<Record<string, string>> = Object.freeze({
  createRingBuffer: '@nodelinq/core/collections/ring-buffer',
  createPriorityQueue: '@nodelinq/core/collections/priority-queue',
  createFrozenDictionary: '@nodelinq/core/collections/frozen',
  createFrozenSet: '@nodelinq/core/collections/frozen',
  createCharSearchValues: '@nodelinq/core/search/values',
  createByteSearchValues: '@nodelinq/core/search/values',
  createStringSearchValues: '@nodelinq/core/search/values',
  getSystemTimeProvider: '@nodelinq/core/time',
  delay: '@nodelinq/core/time',
  createFakeTimeProvider: '@nodelinq/core/time/testing',
});

const ASYNC_SUBPATH_MAP: Readonly<Record<string, string>> = Object.freeze({
  createBoundedChannel: '@nodelinq/async/channels',
  createUnboundedChannel: '@nodelinq/async/channels',
  ChannelClosedError: '@nodelinq/async/channels',
  createUnboundedPrioritizedChannel: '@nodelinq/async/channels/prioritized',
  createPeriodicTimer: '@nodelinq/async/timers',
  createConcurrencyLimiter: '@nodelinq/async/rate-limiting',
  createFixedWindowRateLimiter: '@nodelinq/async/rate-limiting',
  createSlidingWindowRateLimiter: '@nodelinq/async/rate-limiting',
  createTokenBucketRateLimiter: '@nodelinq/async/rate-limiting',
  createPartitionedRateLimiter: '@nodelinq/async/rate-limiting',
  createChainedRateLimiter: '@nodelinq/async/rate-limiting',
  createResiliencePipeline: '@nodelinq/async/resilience',
  retry: '@nodelinq/async/resilience',
  circuitBreaker: '@nodelinq/async/resilience',
  timeout: '@nodelinq/async/resilience',
  hedging: '@nodelinq/async/resilience',
  fallback: '@nodelinq/async/resilience',
  createBufferBlock: '@nodelinq/async/dataflow',
  createTransformBlock: '@nodelinq/async/dataflow',
  createActionBlock: '@nodelinq/async/dataflow',
  createJoinBlock: '@nodelinq/async/dataflow',
  createBatchBlock: '@nodelinq/async/dataflow',
});

interface ImportSpecifierNode extends LooseNode {
  readonly imported?: { readonly name?: string };
  readonly local?: { readonly name?: string };
}

interface ImportDeclNode extends LooseNode {
  readonly source?: { readonly value?: unknown };
  readonly specifiers?: readonly ImportSpecifierNode[];
}

/**
 * Pure AST rule flagging imports from root/mismatched @nodelinq/core or @nodelinq/async
 * packages when a dedicated zero-retention subpath exists (with autofix).
 */
export const preferSubpathImportRule = {
  meta: {
    type: 'suggestion' as const,
    fixable: 'code' as const,
    docs: {
      description: 'Prefer autonomous tree-shakeable @nodelinq subpath imports over root barrel imports.',
    },
    schema: [],
    messages: {
      useSubpath: 'Import "{{name}}" from "{{subpath}}" instead of "{{source}}" to preserve subpath tree-shaking.',
    },
  },
  create(context: SafetyRuleContext) {
    return {
      ImportDeclaration(rawNode: LooseNode): void {
        const node = rawNode as ImportDeclNode;
        const src = node.source?.value;
        if (src !== '@nodelinq/core' && src !== '@nodelinq/async') {
          return;
        }
        const lookup = src === '@nodelinq/core' ? CORE_SUBPATH_MAP : ASYNC_SUBPATH_MAP;
        const specs = node.specifiers ?? [];
        if (specs.length === 0) return;

        for (const spec of specs) {
          if (spec.type !== 'ImportSpecifier') continue;
          const importedName = spec.imported?.name;
          if (importedName === undefined) continue;
          const targetSubpath = lookup[importedName];
          if (targetSubpath === undefined) continue;

          const canFixAll = specs.every(
            (s) => s.type === 'ImportSpecifier' && s.imported?.name !== undefined && lookup[s.imported.name] === targetSubpath,
          );

          context.report({
            node: spec,
            messageId: 'useSubpath',
            data: { name: importedName, subpath: targetSubpath, source: src },
            fix: canFixAll && node.source !== undefined
              ? (fixer) => fixer.replaceText(node.source as LooseNode, `'${targetSubpath}'`)
              : undefined,
          });
        }
      },
    };
  },
};

/**
 * Pure AST rule banning Object.create(null) and { __proto__: null } on hot paths
 * unless used directly as `new Proxy(Object.create(null), ...)`.
 */
export const noNullProtoHotPathRule = {
  meta: {
    type: 'problem' as const,
    docs: {
      description: 'Disallow null-prototype dictionary objects on hot paths to preserve V8 Hidden Classes.',
    },
    schema: [],
    messages: {
      avoidNullProto: 'Avoid Object.create(null) / { __proto__: null } on hot paths; populate `{}` in fast mode and use Map or Object.setPrototypeOf() only when needed.',
    },
  },
  create(context: SafetyRuleContext) {
    return {
      CallExpression(node: LooseNode): void {
        if (
          node.callee?.type === 'MemberExpression' &&
          node.callee.object?.name === 'Object' &&
          node.callee.property?.name === 'create' &&
          (node.arguments?.length ?? 0) >= 1 &&
          node.arguments![0]?.type === 'Literal' &&
          node.arguments![0]?.value === null
        ) {
          const p = node.parent;
          if (p?.type === 'NewExpression' && p.callee?.name === 'Proxy') {
            return;
          }
          context.report({ node, messageId: 'avoidNullProto' });
        }
      },
      Property(node: LooseNode): void {
        if (
          node.key?.type === 'Identifier' &&
          node.key.name === '__proto__' &&
          node.value !== null &&
          typeof node.value === 'object' &&
          (node.value as LooseNode).type === 'Literal' &&
          (node.value as LooseNode).value === null
        ) {
          context.report({ node, messageId: 'avoidNullProto' });
        }
      },
    };
  },
};
