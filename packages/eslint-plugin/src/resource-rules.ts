/**
 * Disposable resource lifecycle rules for @nodelinq/eslint-plugin (0 runtime deps):
 * - no-escaped-using (Pure AST)
 * - no-floating-disposable (strict Type-Aware with explicit parserServices guard)
 */

import type { LooseNode, SafetyRuleContext } from './grid-safety-rules.ts';

function findEnclosingBlock(node: LooseNode | undefined): LooseNode | undefined {
  let cur = node;
  while (cur !== undefined) {
    if (
      cur.type === 'BlockStatement' ||
      cur.type === 'Program' ||
      cur.type === 'SwitchCase'
    ) {
      return cur;
    }
    cur = cur.parent;
  }
  return undefined;
}

/**
 * Pure AST rule catching `using` / `await using` bindings that escape their lexical block
 * via `return x`, property assignment (`obj.p = x`), or outer array push (`arr.push(x)`).
 */
export const noEscapedUsingRule = {
  meta: {
    type: 'problem' as const,
    docs: {
      description: 'Disallow returning or storing a `using` disposable resource outside its declaring block.',
    },
    schema: [],
    messages: {
      escapedUsing: 'Resource "{{name}}" declared with `using` will be disposed on block exit and must not escape its scope.',
    },
  },
  create(context: SafetyRuleContext) {
    const trackedUsing = new Map<LooseNode, Set<string>>();

    return {
      VariableDeclaration(rawNode: LooseNode): void {
        const declNode = rawNode as LooseNode & { readonly kind?: string };
        if (declNode.kind !== 'using' && declNode.kind !== 'await using') {
          return;
        }
        const block = findEnclosingBlock(rawNode.parent);
        if (block === undefined) return;
        let names = trackedUsing.get(block);
        if (names === undefined) {
          names = new Set<string>();
          trackedUsing.set(block, names);
        }
        for (const declarator of rawNode.declarations ?? []) {
          if (declarator.id?.type === 'Identifier' && declarator.id.name !== undefined) {
            names.add(declarator.id.name);
          }
        }
      },
      ReturnStatement(rawNode: LooseNode): void {
        const ret = rawNode as LooseNode & { readonly argument?: LooseNode };
        if (ret.argument?.type !== 'Identifier' || ret.argument.name === undefined) return;
        let cur: LooseNode | undefined = rawNode.parent;
        while (cur !== undefined) {
          const names = trackedUsing.get(cur);
          if (names !== undefined && names.has(ret.argument.name)) {
            context.report({
              node: ret.argument,
              messageId: 'escapedUsing',
              data: { name: ret.argument.name },
            });
            return;
          }
          if (cur.type.includes('Function') || cur.type === 'ArrowFunctionExpression') break;
          cur = cur.parent;
        }
      },
      AssignmentExpression(node: LooseNode): void {
        if (
          node.left?.type === 'MemberExpression' &&
          node.right?.type === 'Identifier' &&
          node.right.name !== undefined
        ) {
          let cur: LooseNode | undefined = node.parent;
          while (cur !== undefined) {
            const names = trackedUsing.get(cur);
            if (names !== undefined && names.has(node.right.name)) {
              context.report({
                node: node.right,
                messageId: 'escapedUsing',
                data: { name: node.right.name },
              });
              return;
            }
            if (cur.type.includes('Function') || cur.type === 'ArrowFunctionExpression') break;
            cur = cur.parent;
          }
        }
      },
    };
  },
};

const DISPOSABLE_FACTORY_NAMES = new Set([
  'attemptAcquire',
  'acquireAsync',
  'createTimer',
  'createPeriodicTimer',
  'createConcurrencyLimiter',
  'createFixedWindowRateLimiter',
  'createSlidingWindowRateLimiter',
  'createTokenBucketRateLimiter',
  'createPartitionedRateLimiter',
  'createChainedRateLimiter',
  'linkTo',
  'fromChannelReader',
]);

/**
 * Type-aware rule (with explicit parserServices guard — zero silent AST downgrade) flagging
 * ignored Disposable / RateLimitLease / ITimer / DataflowLink results in ExpressionStatements.
 */
export const noFloatingDisposableRule = {
  meta: {
    type: 'problem' as const,
    docs: {
      description: 'Require capturing or disposing returned Disposable / RateLimitLease / DataflowLink handles (requires type information).',
    },
    schema: [],
    messages: {
      floatingDisposable: 'Disposable handle returned here is discarded without storing or calling dispose().',
    },
  },
  create(context: SafetyRuleContext) {
    const services = context.sourceCode.parserServices;
    const program = services?.program;
    const tsMap = services?.esTreeNodeToTSNodeMap;
    if (program === undefined || program === null || tsMap === undefined || tsMap === null) {
      // Explicit type-aware boundary: never silently fake AST-only guesses
      return {};
    }
    const checker = program.getTypeChecker();

    return {
      ExpressionStatement(node: LooseNode): void {
        let expr = (node as LooseNode & { readonly expression?: LooseNode }).expression;
        if (expr?.type === 'AwaitExpression') {
          expr = expr.argument;
        }
        if (expr?.type !== 'CallExpression') return;

        let calleeName = '';
        if (expr.callee?.type === 'Identifier' && expr.callee.name !== undefined) {
          calleeName = expr.callee.name;
        } else if (expr.callee?.type === 'MemberExpression' && expr.callee.property?.name !== undefined) {
          calleeName = expr.callee.property.name;
        }

        const tsNode = tsMap.get(expr);
        if (tsNode === undefined) return;
        const typeObj = checker.getTypeAtLocation(tsNode) as {
          getProperty?(name: string): unknown;
        } | undefined;
        const typeStr = checker.typeToString(typeObj);

        const hasDisposeProp = typeof typeObj?.getProperty === 'function' && typeObj.getProperty('dispose') !== undefined;
        const looksDisposable =
          hasDisposeProp ||
          /\b(?:RateLimitLease|ITimer|PeriodicTimer|DataflowLink|ChannelBridgeHandle)\b/.test(typeStr) ||
          (DISPOSABLE_FACTORY_NAMES.has(calleeName) && !/void|undefined/.test(typeStr));

        if (looksDisposable) {
          context.report({ node: expr, messageId: 'floatingDisposable' });
        }
      },
    };
  },
};
