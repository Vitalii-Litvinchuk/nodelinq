/**
 * Four safety & reactivity rules for @nodelinq/grid (zero runtime dependencies):
 * - no-mutation-in-render-callback
 * - no-direct-store-bypass
 * - no-unsafe-clipboard-html (AST-only)
 * - no-unwrapped-proxy-in-linq
 */

import {
  MUTATING_COLLECTION_METHODS,
  RENDER_CALLBACK_REGEX,
  RENDER_CALLBACK_TYPES,
  RULE_MESSAGES,
} from './config.ts';

export interface LooseNode {
  readonly type: string;
  readonly parent?: LooseNode;
  readonly left?: LooseNode;
  readonly right?: LooseNode;
  readonly argument?: LooseNode;
  readonly callee?: LooseNode;
  readonly object?: LooseNode;
  readonly property?: LooseNode;
  readonly key?: LooseNode;
  readonly value?: LooseNode | unknown;
  readonly name?: string;
  readonly id?: LooseNode;
  readonly init?: LooseNode;
  readonly declarations?: readonly LooseNode[];
  readonly arguments?: readonly LooseNode[];
  readonly params?: readonly LooseNode[];
  readonly properties?: readonly LooseNode[];
}

export interface SafetyRuleContext {
  readonly filename?: string;
  readonly physicalFilename?: string;
  readonly sourceCode: {
    readonly parserServices?: {
      readonly program?: {
        getTypeChecker(): {
          getContextualType?(expr: unknown): {
            aliasSymbol?: { getName(): string };
            getSymbol?(): { getName(): string } | undefined;
          } | undefined;
          getTypeAtLocation(node: unknown): unknown;
          typeToString(type: unknown): string;
        };
      };
      readonly esTreeNodeToTSNodeMap?: { get(node: LooseNode): unknown };
    };
    getText(node?: LooseNode): string;
  };
  report(descriptor: {
    node: LooseNode;
    messageId: string;
    data?: Record<string, string>;
    fix?: ((fixer: { replaceText(node: LooseNode, text: string): unknown }) => unknown) | undefined;
    suggest?: readonly {
      messageId: string;
      fix(fixer: { replaceText(node: LooseNode, text: string): unknown }): unknown;
    }[];
  }): void;
}

function getIdentOrLiteral(node: LooseNode | undefined): string | undefined {
  if (!node) return undefined;
  if (node.type === 'Identifier') return node.name;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  return undefined;
}

function getRootIdentifier(node: LooseNode | undefined): string | undefined {
  let cur = node;
  while (cur && cur.type === 'MemberExpression') {
    cur = cur.object;
  }
  return cur?.type === 'Identifier' ? cur.name : undefined;
}

/** Rule 5: `@nodelinq/no-mutation-in-render-callback` */
export const noMutationInRenderCallbackRule = {
  meta: {
    type: 'problem' as const,
    hasSuggestions: true,
    docs: { description: 'Forbid state and data mutations inside display-only render callbacks.' },
    messages: {
      renderMutationForbidden: RULE_MESSAGES.renderMutationForbidden,
      suggestImmutableSort: RULE_MESSAGES.suggestImmutableSort,
    },
    schema: [],
  },
  defaultOptions: [],
  create(context: SafetyRuleContext) {
    const scopeStack: Set<string>[] = [];

    function isRenderFunction(node: LooseNode): boolean {
      const parent = node.parent;
      if (parent?.type === 'Property' || parent?.type === 'JSXExpressionContainer') {
        const keySource = parent.type === 'Property' ? getIdentOrLiteral(parent.key) : getIdentOrLiteral(parent.parent?.key ?? parent.parent?.id);
        if (keySource && RENDER_CALLBACK_REGEX.test(keySource)) return true;
      }
      const services = context.sourceCode.parserServices;
      const program = services?.program;
      const map = services?.esTreeNodeToTSNodeMap;
      if (program && map) {
        const checker = program.getTypeChecker();
        const tsNode = map.get(node);
        const contextual = tsNode !== undefined ? checker.getContextualType?.(tsNode) : undefined;
        const aliasName = contextual?.aliasSymbol?.getName() ?? contextual?.getSymbol?.()?.getName();
        if (aliasName && RENDER_CALLBACK_TYPES.has(aliasName)) return true;
      }
      return false;
    }

    const inRender = () => scopeStack.length > 0;
    const isFreshLocal = (name: string | undefined): boolean =>
      name !== undefined && scopeStack.length > 0 && scopeStack[scopeStack.length - 1]!.has(name);

    return {
      ':function'(node: LooseNode) {
        if (isRenderFunction(node)) {
          scopeStack.push(new Set<string>());
        }
      },
      ':function:exit'(node: LooseNode) {
        if (isRenderFunction(node) && scopeStack.length > 0) {
          scopeStack.pop();
        }
      },
      VariableDeclarator(node: LooseNode) {
        if (!inRender() || node.id?.type !== 'Identifier' || !node.id.name) return;
        const init = node.init;
        if (
          init &&
          (init.type === 'ArrayExpression' ||
            init.type === 'ObjectExpression' ||
            (init.type === 'NewExpression' && (init.callee?.name === 'Map' || init.callee?.name === 'Set')))
        ) {
          scopeStack[scopeStack.length - 1]!.add(node.id.name);
        }
      },
      AssignmentExpression(node: LooseNode) {
        if (!inRender() || node.left?.type !== 'MemberExpression') return;
        if (isFreshLocal(getRootIdentifier(node.left))) return;
        context.report({
          node,
          messageId: 'renderMutationForbidden',
          data: { expr: context.sourceCode.getText(node.left) },
        });
      },
      UpdateExpression(node: LooseNode) {
        if (!inRender() || node.argument?.type !== 'MemberExpression') return;
        if (isFreshLocal(getRootIdentifier(node.argument))) return;
        context.report({
          node,
          messageId: 'renderMutationForbidden',
          data: { expr: context.sourceCode.getText(node) },
        });
      },
      UnaryExpression(node: LooseNode & { readonly operator?: string }) {
        if (!inRender() || node.operator !== 'delete' || node.argument?.type !== 'MemberExpression') return;
        if (isFreshLocal(getRootIdentifier(node.argument))) return;
        context.report({
          node,
          messageId: 'renderMutationForbidden',
          data: { expr: context.sourceCode.getText(node) },
        });
      },
      CallExpression(node: LooseNode) {
        if (!inRender()) return;
        const callee = node.callee;
        if (callee?.type === 'Identifier' && callee.name) {
          if (callee.name === 'setStore' || callee.name === 'dispatch' || callee.name === 'commit') {
            context.report({
              node,
              messageId: 'renderMutationForbidden',
              data: { expr: callee.name },
            });
          }
          return;
        }
        if (callee?.type === 'MemberExpression') {
          const method = getIdentOrLiteral(callee.property);
          if (!method || !MUTATING_COLLECTION_METHODS.has(method)) return;
          const rootName = getRootIdentifier(callee.object);
          if (isFreshLocal(rootName)) return;
          const suggest =
            method === 'sort' && callee.property
              ? [
                  {
                    messageId: 'suggestImmutableSort',
                    fix: (fixer: { replaceText(n: LooseNode, text: string): unknown }) =>
                      fixer.replaceText(callee.property!, 'toSorted'),
                  },
                ]
              : undefined;
          context.report({
            node,
            messageId: 'renderMutationForbidden',
            data: { expr: context.sourceCode.getText(callee) },
            suggest,
          });
        }
      },
    };
  },
};

/** Rule 6: `@nodelinq/no-direct-store-bypass` */
export const noDirectStoreBypassRule = {
  meta: {
    type: 'problem' as const,
    docs: { description: 'Prevent direct @nodelinq/live collection mutations inside UI/grid renderers bypassing enqueueWrite().' },
    messages: { directStoreBypass: RULE_MESSAGES.directStoreBypass },
    schema: [],
  },
  defaultOptions: [],
  create(context: SafetyRuleContext) {
    const DIRECT_MUTATORS = new Set(['set', 'setMany', 'patch', 'delete', 'clear']);
    const COLLECTION_NAMES = /(Collection|liveCollection|collection|store|rowsCollection)$/i;
    let inComponentOrRender = 0;

    function isUiRenderFunc(node: LooseNode): boolean {
      const idName = node.id?.name;
      if (idName && /^[A-Z].*(Grid|Row|Card|Cell|Table|View)$/.test(idName)) return true;
      const keyName = node.parent?.type === 'Property' ? getIdentOrLiteral(node.parent.key) : undefined;
      return Boolean(keyName && RENDER_CALLBACK_REGEX.test(keyName));
    }

    return {
      ':function'(node: LooseNode) {
        if (isUiRenderFunc(node)) inComponentOrRender++;
      },
      ':function:exit'(node: LooseNode) {
        if (isUiRenderFunc(node) && inComponentOrRender > 0) inComponentOrRender--;
      },
      CallExpression(node: LooseNode) {
        if (inComponentOrRender === 0) return;
        const callee = node.callee;
        if (callee?.type !== 'MemberExpression') return;
        const method = getIdentOrLiteral(callee.property);
        const objName = getRootIdentifier(callee.object);
        if (method && DIRECT_MUTATORS.has(method) && objName && COLLECTION_NAMES.test(objName)) {
          context.report({
            node,
            messageId: 'directStoreBypass',
            data: { method: `${objName}.${method}` },
          });
        }
      },
    };
  },
};

/** Rule 7 (AST-only): `@nodelinq/no-unsafe-clipboard-html` */
export const noUnsafeClipboardHtmlRule = {
  meta: {
    type: 'problem' as const,
    docs: { description: 'Disallow raw innerHTML/outerHTML/insertAdjacentHTML/unsafe setHTMLUnsafe inside clipboard parsers.' },
    messages: { unsafeClipboardHtml: RULE_MESSAGES.unsafeClipboardHtml },
    schema: [],
  },
  defaultOptions: [],
  create(context: SafetyRuleContext) {
    const file = context.filename ?? context.physicalFilename ?? '';
    const isClipboardFile = /clipboard/i.test(file);
    let inClipboardFunc = 0;

    function isClipboardFn(node: LooseNode): boolean {
      const name = node.id?.name ?? (node.parent?.type === 'Property' ? getIdentOrLiteral(node.parent.key) : undefined);
      return Boolean(name && /(Clipboard|HtmlTable|Sanitize)/i.test(name));
    }

    const active = () => isClipboardFile || inClipboardFunc > 0;

    return {
      ':function'(node: LooseNode) {
        if (isClipboardFn(node)) inClipboardFunc++;
      },
      ':function:exit'(node: LooseNode) {
        if (isClipboardFn(node) && inClipboardFunc > 0) inClipboardFunc--;
      },
      AssignmentExpression(node: LooseNode) {
        if (!active() || node.left?.type !== 'MemberExpression') return;
        const prop = getIdentOrLiteral(node.left.property);
        if (prop === 'innerHTML' || prop === 'outerHTML') {
          context.report({ node, messageId: 'unsafeClipboardHtml', data: { sink: prop } });
        }
      },
      CallExpression(node: LooseNode) {
        if (!active() || node.callee?.type !== 'MemberExpression') return;
        const prop = getIdentOrLiteral(node.callee.property);
        if (prop === 'insertAdjacentHTML') {
          context.report({ node, messageId: 'unsafeClipboardHtml', data: { sink: prop } });
        } else if (prop === 'setHTMLUnsafe' && (node.arguments?.length ?? 0) < 2) {
          context.report({ node, messageId: 'unsafeClipboardHtml', data: { sink: 'setHTMLUnsafe (without sanitizer)' } });
        }
      },
    };
  },
};

/** Rule 8: `@nodelinq/no-unwrapped-proxy-in-linq` */
export const noUnwrappedProxyInLinqRule = {
  meta: {
    type: 'suggestion' as const,
    hasSuggestions: true,
    docs: { description: 'Warn when passing a reactive Solid Store or Proxy directly into $() / asEnumerable() without snapshot()/toRaw().' },
    messages: {
      unwrappedProxyInLinq: RULE_MESSAGES.unwrappedProxyInLinq,
      suggestSnapshotWrap: RULE_MESSAGES.suggestSnapshotWrap,
    },
    schema: [],
  },
  defaultOptions: [],
  create(context: SafetyRuleContext) {
    const LINQ_LIFTERS = new Set(['$', 'asEnumerable']);
    const STORE_NAME_HEURISTIC = /^(store|.*Store|proxyState)$/;

    function looksReactiveProxy(arg: LooseNode): boolean {
      const services = context.sourceCode.parserServices;
      const program = services?.program;
      const map = services?.esTreeNodeToTSNodeMap;
      if (program && map) {
        const checker = program.getTypeChecker();
        const tsNode = map.get(arg);
        if (tsNode) {
          const tStr = checker.typeToString(checker.getTypeAtLocation(tsNode));
          if (/\b(Store|StoreNode|ReactiveProxy)\b/.test(tStr)) return true;
        }
      }
      const root = getRootIdentifier(arg);
      return Boolean(root && STORE_NAME_HEURISTIC.test(root));
    }

    return {
      CallExpression(node: LooseAstOrNode) {
        const callee = node.callee;
        if (callee?.type !== 'Identifier' || !callee.name || !LINQ_LIFTERS.has(callee.name)) return;
        const arg = node.arguments?.[0];
        if (!arg) return;
        if (arg.type === 'CallExpression') {
          const unwrapFn = arg.callee?.type === 'Identifier' ? arg.callee.name : undefined;
          if (unwrapFn === 'snapshot' || unwrapFn === 'toRaw') return;
        }
        if (looksReactiveProxy(arg)) {
          const argText = context.sourceCode.getText(arg);
          context.report({
            node: arg,
            messageId: 'unwrappedProxyInLinq',
            data: { arg: argText },
            suggest: [
              {
                messageId: 'suggestSnapshotWrap',
                fix: (fixer) => fixer.replaceText(arg, `snapshot(${argText})`),
              },
            ],
          });
        }
      },
    };
  },
};

type LooseAstOrNode = LooseNode;
