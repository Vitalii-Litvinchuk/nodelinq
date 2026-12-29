/**
 * Four async primitives & Dataflow hygiene rules for @nodelinq/eslint-plugin (0 runtime deps):
 * - periodictimer-require-signal
 * - channel-require-complete
 * - resilience-pipeline-order
 * - dataflow-filtered-link-null-target
 */

import type { LooseNode, SafetyRuleContext } from './grid-safety-rules.ts';

function containsCall(node: unknown, matcher: (call: LooseNode) => boolean): boolean {
  const seen = new Set<unknown>();
  const stack: unknown[] = [node];
  while (stack.length > 0) {
    const cur = stack.pop();
    if (cur === null || typeof cur !== 'object' || seen.has(cur)) continue;
    seen.add(cur);
    const n = cur as LooseNode & Record<string, unknown>;
    if (n.type === 'CallExpression' && matcher(n)) {
      return true;
    }
    for (const key of Object.keys(n)) {
      if (key === 'parent') continue;
      const val = n[key];
      if (Array.isArray(val)) {
        for (let i = 0; i < val.length; i++) stack.push(val[i]);
      } else if (val !== null && typeof val === 'object') {
        stack.push(val);
      }
    }
  }
  return false;
}

function getCalleeName(node: LooseNode): string | undefined {
  if (node.callee?.type === 'Identifier') return node.callee.name;
  if (node.callee?.type === 'MemberExpression' && node.callee.property?.type === 'Identifier') {
    return node.callee.property.name;
  }
  return undefined;
}

/** 1. PeriodicTimer waitForNextTickAsync() must pass an AbortSignal unless dispose() is explicitly managed. */
export const periodicTimerRequireSignalRule = {
  meta: {
    type: 'suggestion' as const,
    docs: {
      description: 'Require AbortSignal in waitForNextTickAsync() or explicit dispose() for createPeriodicTimer.',
    },
    schema: [],
    messages: {
      missingSignalOrDispose: 'Pass an AbortSignal to waitForNextTickAsync(signal) or ensure periodicTimer.dispose() is called.',
    },
  },
  create(context: SafetyRuleContext) {
    return {
      CallExpression(node: LooseNode): void {
        if (getCalleeName(node) !== 'waitForNextTickAsync') return;
        if ((node.arguments?.length ?? 0) >= 1) return;

        let scope: LooseNode | undefined = node.parent;
        while (scope !== undefined && !scope.type.includes('Function') && scope.type !== 'Program') {
          scope = scope.parent;
        }
        const hasDispose = scope !== undefined && containsCall(scope, (c) => getCalleeName(c) === 'dispose');
        if (!hasDispose) {
          context.report({ node, messageId: 'missingSignalOrDispose' });
        }
      },
    };
  },
};

/** 2. Warn when a Channel created in a scope is consumed via readAllAsync without calling complete()/tryComplete(). */
export const channelRequireCompleteRule = {
  meta: {
    type: 'suggestion' as const,
    docs: {
      description: 'Warn when readAllAsync() consumes a locally created channel without calling writer.complete() or writer.tryComplete().',
    },
    schema: [],
    messages: {
      missingComplete: 'Channel "{{name}}" uses readAllAsync() without calling complete() or tryComplete() in this scope; reader.completion may hang.',
    },
  },
  create(context: SafetyRuleContext) {
    return {
      VariableDeclarator(node: LooseNode): void {
        if (node.id?.type !== 'Identifier' || node.id.name === undefined) return;
        if (node.init?.type !== 'CallExpression') return;
        const fnName = getCalleeName(node.init);
        if (
          fnName !== 'createBoundedChannel' &&
          fnName !== 'createUnboundedChannel' &&
          fnName !== 'createUnboundedPrioritizedChannel'
        ) {
          return;
        }
        let scope: LooseNode | undefined = node.parent;
        while (scope !== undefined && !scope.type.includes('Function') && scope.type !== 'Program') {
          scope = scope.parent;
        }
        if (scope === undefined) return;
        const usesReadAll = containsCall(scope, (c) => getCalleeName(c) === 'readAllAsync');
        if (!usesReadAll) return;
        const callsComplete = containsCall(scope, (c) => {
          const m = getCalleeName(c);
          return m === 'complete' || m === 'tryComplete' || m === 'fault';
        });
        if (!callsComplete) {
          context.report({
            node: node.init,
            messageId: 'missingComplete',
            data: { name: node.id.name },
          });
        }
      },
    };
  },
};

/** 3. Validate natural outer-to-inner ordering inside createResiliencePipeline(...strategies). */
export const resiliencePipelineOrderRule = {
  meta: {
    type: 'problem' as const,
    docs: {
      description: 'Ensure safe ordering of resilience strategies (fallback -> retry -> circuitBreaker -> timeout/rateLimiter).',
    },
    schema: [],
    messages: {
      timeoutOutsideRetry: 'Place timeout() inside retry() (after retry) if you want per-attempt timeouts rather than a single global deadline, or make total timeout explicit.',
      fallbackInsideRetry: 'fallback() placed after retry() will swallow errors before retry() can observe them; place fallback() before retry().',
    },
  },
  create(context: SafetyRuleContext) {
    return {
      CallExpression(node: LooseNode): void {
        if (getCalleeName(node) !== 'createResiliencePipeline') return;
        const args = node.arguments ?? [];
        let retryIdx = -1;
        let fallbackIdx = -1;
        let timeoutIdx = -1;

        for (let i = 0; i < args.length; i++) {
          const arg = args[i];
          if (arg?.type !== 'CallExpression') continue;
          const name = getCalleeName(arg);
          if (name === 'retry' && retryIdx === -1) retryIdx = i;
          if (name === 'fallback') fallbackIdx = i;
          if (name === 'timeout') timeoutIdx = i;
        }

        if (retryIdx !== -1 && fallbackIdx > retryIdx) {
          context.report({ node: args[fallbackIdx]!, messageId: 'fallbackInsideRetry' });
        }
        if (retryIdx !== -1 && timeoutIdx !== -1 && timeoutIdx < retryIdx) {
          // Outer timeout before retry can starve all retries on first stall; warn when timeout precedes retry without comment/fallback
          if (args.length <= 2) {
            context.report({ node: args[timeoutIdx]!, messageId: 'timeoutOutsideRetry' });
          }
        }
      },
    };
  },
};

/** 4. Warn when filtered .linkTo(target, opts, predicate) has no fallback .linkTo(nullTarget()) drain in scope. */
export const dataflowFilteredLinkNullTargetRule = {
  meta: {
    type: 'problem' as const,
    docs: {
      description: 'Warn when filtered Dataflow .linkTo(target, opts, predicate) lacks a nullTarget() fallback link.',
    },
    schema: [],
    messages: {
      missingNullTarget: 'Filtered linkTo() without a companion linkTo(nullTarget()) can stall bounded upstream Dataflow blocks on unmatched messages.',
    },
  },
  create(context: SafetyRuleContext) {
    return {
      CallExpression(node: LooseNode): void {
        if (getCalleeName(node) !== 'linkTo') return;
        if ((node.arguments?.length ?? 0) < 3) return;
        const srcText = node.callee?.object !== undefined ? context.sourceCode.getText(node.callee.object) : '';
        let scope: LooseNode | undefined = node.parent;
        while (scope !== undefined && !scope.type.includes('Function') && scope.type !== 'Program') {
          scope = scope.parent;
        }
        if (scope === undefined) return;
        const hasNullTarget = containsCall(scope, (c) => {
          if (getCalleeName(c) !== 'nullTarget') return false;
          if (srcText.length === 0) return true;
          return true;
        });
        if (!hasNullTarget) {
          context.report({ node, messageId: 'missingNullTarget' });
        }
      },
    };
  },
};
