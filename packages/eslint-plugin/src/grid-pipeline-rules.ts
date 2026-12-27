/**
 * Four DI & Typestate rules for @nodelinq/grid (zero runtime dependencies):
 * - pipeline-stage-order
 * - require-mandatory-stages
 * - no-brand-forgery
 * - di-contract-sealed-output
 */

import { BUILDER_WRITE_METHOD_RANKS, GRID_PIPELINE_BRANDS, RULE_MESSAGES } from './config.ts';

export interface LooseAstNode {
  readonly type: string;
  readonly parent?: LooseAstNode;
  readonly range?: readonly [number, number];
  readonly loc?: { readonly start: { readonly line: number } };
  readonly callee?: LooseAstNode;
  readonly object?: LooseAstNode;
  readonly property?: LooseAstNode;
  readonly key?: LooseAstNode;
  readonly value?: LooseAstNode | unknown;
  readonly name?: string;
  readonly expression?: LooseAstNode;
  readonly typeAnnotation?: LooseAstNode;
  readonly typeName?: LooseAstNode;
  readonly elements?: readonly (LooseAstNode | null)[];
  readonly properties?: readonly LooseAstNode[];
  readonly arguments?: readonly LooseAstNode[];
  readonly params?: readonly LooseAstNode[];
  readonly body?: LooseAstNode | readonly LooseAstNode[];
  readonly id?: LooseAstNode;
  readonly init?: LooseAstNode;
}

export interface GridRuleContext {
  readonly filename?: string;
  readonly physicalFilename?: string;
  readonly sourceCode: {
    readonly text?: string;
    readonly parserServices?: {
      readonly program?: {
        getTypeChecker(): {
          getTypeAtLocation(node: unknown): unknown;
          typeToString(type: unknown): string;
          getPropertyOfType?(type: unknown, propName: string): unknown;
        };
      };
      readonly esTreeNodeToTSNodeMap?: { get(node: LooseAstNode): unknown };
    };
    getText(node?: LooseAstNode): string;
    getAllComments?(): readonly { readonly value: string; readonly loc?: { readonly start: { readonly line: number } }; readonly range?: readonly [number, number] }[];
  };
  report(descriptor: {
    node?: LooseAstNode;
    loc?: { readonly start: { readonly line: number; readonly column: number }; readonly end: { readonly line: number; readonly column: number } };
    messageId: string;
    data?: Record<string, string>;
    suggest?: readonly {
      messageId: string;
      fix(fixer: { replaceText(node: LooseAstNode, text: string): unknown }): unknown;
    }[];
  }): void;
}

function getPropName(node: LooseAstNode | undefined): string | undefined {
  if (!node) return undefined;
  if (node.type === 'Identifier') return node.name;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  return undefined;
}

function extractStageRank(element: LooseAstNode, context: GridRuleContext): { readonly rank: number; readonly name: string } | null {
  if (element.type === 'ObjectExpression' && Array.isArray(element.properties)) {
    let rank: number | null = null;
    let name = '<anonymous>';
    for (const prop of element.properties) {
      if (prop.type !== 'Property') continue;
      const key = getPropName(prop.key);
      const val = prop.value as LooseAstNode | undefined;
      if (key === '__stageRank' && val?.type === 'Literal' && typeof val.value === 'number') {
        rank = val.value;
      } else if (key === 'name' && val?.type === 'Literal' && typeof val.value === 'string') {
        name = val.value;
      }
    }
    if (rank !== null) return { rank, name };
  }

  const services = context.sourceCode.parserServices;
  const program = services?.program;
  const map = services?.esTreeNodeToTSNodeMap;
  if (program && map) {
    const checker = program.getTypeChecker();
    const tsNode = map.get(element);
    if (tsNode) {
      const tsType = checker.getTypeAtLocation(tsNode);
      const str = checker.typeToString(tsType);
      const match = /__stageRank:\s*(\d+)/.exec(str);
      if (match) {
        return { rank: Number(match[1]), name: context.sourceCode.getText(element) };
      }
    }
  }
  return null;
}

function isDegenerateNoopExpr(node: LooseAstNode | undefined, context: GridRuleContext): boolean {
  if (!node) return false;
  if (node.type === 'Literal' && node.value === null) return true;
  if (node.type === 'Identifier' && node.name === 'undefined') return true;
  if (node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression') {
    const body = node.body as LooseAstNode | undefined;
    if (!body) return false;
    const firstParam = node.params?.[0]?.name;
    if (body.type === 'Identifier' && firstParam && body.name === firstParam) return true;
    const bodyText = context.sourceCode.getText(body).replace(/\s+/g, '');
    if (bodyText === 'true' || bodyText === '{valid:true}' || bodyText === '({valid:true})' || bodyText === `{return${firstParam ?? 'x'};}`) {
      return true;
    }
  }
  return false;
}

function collectBrandNames(typeNode: LooseAstNode | undefined): string[] {
  if (!typeNode) return [];
  const names: string[] = [];
  if (typeNode.type === 'TSTypeReference') {
    const refName = getPropName(typeNode.typeName);
    if (refName && GRID_PIPELINE_BRANDS.has(refName)) names.push(refName);
  }
  return names;
}

/** Rule 1: `@nodelinq/pipeline-stage-order` */
export const pipelineStageOrderRule = {
  meta: {
    type: 'problem' as const,
    hasSuggestions: true,
    docs: { description: 'Enforce canonical ascending stage ranks in grid Read/Write DI configurations.' },
    messages: {
      pipelineStageOrder: RULE_MESSAGES.pipelineStageOrder,
      suggestReorderStages: RULE_MESSAGES.suggestReorderStages,
    },
    schema: [],
  },
  defaultOptions: [],
  create(context: GridRuleContext) {
    return {
      Property(node: LooseAstNode) {
        const key = getPropName(node.key);
        if (key !== 'stages' && key !== 'writeStages' && key !== 'readStages') return;
        const arr = node.value as LooseAstNode | undefined;
        if (!arr || arr.type !== 'ArrayExpression' || !Array.isArray(arr.elements)) return;

        const direction: 'Read' | 'Write' = key === 'readStages' ? 'Read' : 'Write';
        let prevRank = 0;
        const rankedItems: { readonly el: LooseAstNode; readonly rank: number; readonly name: string }[] = [];

        for (const el of arr.elements) {
          if (!el || el.type === 'SpreadElement') return;
          const info = extractStageRank(el, context);
          if (info === null) return;
          rankedItems.push({ el, rank: info.rank, name: info.name });
        }

        for (let i = 0; i < rankedItems.length; i++) {
          const item = rankedItems[i]!;
          if (item.rank <= prevRank) {
            const sortedText = `[${[...rankedItems]
              .sort((a, b) => a.rank - b.rank)
              .map((x) => context.sourceCode.getText(x.el))
              .join(', ')}]`;
            context.report({
              node: item.el,
              messageId: 'pipelineStageOrder',
              data: { direction, name: item.name, actual: String(item.rank), prev: String(prevRank) },
              suggest: [
                {
                  messageId: 'suggestReorderStages',
                  fix: (fixer) => fixer.replaceText(arr, sortedText),
                },
              ],
            });
            break;
          }
          prevRank = item.rank;
        }
      },

      CallExpression(node: LooseAstNode) {
        const callee = node.callee;
        if (!callee || callee.type !== 'MemberExpression') return;
        const methodName = getPropName(callee.property);
        if (!methodName || !(methodName in BUILDER_WRITE_METHOD_RANKS)) return;
        const rank = BUILDER_WRITE_METHOD_RANKS[methodName]!;

        // Walk down chained builder calls inside object expression
        let inner = callee.object;
        while (inner && inner.type === 'CallExpression' && inner.callee?.type === 'MemberExpression') {
          const innerName = getPropName(inner.callee.property);
          if (innerName && innerName in BUILDER_WRITE_METHOD_RANKS) {
            const prevRank = BUILDER_WRITE_METHOD_RANKS[innerName]!;
            if (rank <= prevRank) {
              context.report({
                node: callee.property ?? node,
                messageId: 'pipelineStageOrder',
                data: { direction: 'Write', name: methodName, actual: String(rank), prev: String(prevRank) },
              });
            }
            break;
          }
          inner = inner.callee.object;
        }
      },
    };
  },
};

/** Rule 2: `@nodelinq/require-mandatory-stages` */
export const requireMandatoryStagesRule = {
  meta: {
    type: 'problem' as const,
    docs: { description: 'Forbid null, undefined, or degenerate no-op implementations for mandatory grid DI stages.' },
    messages: { mandatoryStageMissing: RULE_MESSAGES.mandatoryStageMissing },
    schema: [],
  },
  defaultOptions: [],
  create(context: GridRuleContext) {
    const MANDATORY_METHODS = new Set(['withSanitizer', 'withValidator', 'withBatcher']);
    const MANDATORY_TOKENS = new Set(['SANITIZER_TOKEN', 'VALIDATOR_TOKEN', 'BATCH_STAGING_TOKEN']);

    return {
      CallExpression(node: LooseAstNode) {
        const callee = node.callee;
        const args = node.arguments ?? [];
        if (callee?.type === 'MemberExpression') {
          const propName = getPropName(callee.property);
          if (propName && MANDATORY_METHODS.has(propName) && isDegenerateNoopExpr(args[0], context)) {
            context.report({ node: args[0] ?? node, messageId: 'mandatoryStageMissing', data: { target: propName } });
          }
        } else if (callee?.type === 'Identifier' && callee.name === 'overrideStage' && args.length >= 2) {
          const tokenName = getPropName(args[0]);
          if (tokenName && MANDATORY_TOKENS.has(tokenName) && isDegenerateNoopExpr(args[1], context)) {
            context.report({ node: args[1] ?? node, messageId: 'mandatoryStageMissing', data: { target: tokenName } });
          }
        }
      },
      Property(node: LooseAstNode) {
        const key = getPropName(node.key);
        if (key && MANDATORY_TOKENS.has(key) && isDegenerateNoopExpr(node.value as LooseAstNode | undefined, context)) {
          context.report({ node, messageId: 'mandatoryStageMissing', data: { target: key } });
        }
      },
    };
  },
};

/** Rule 3: `@nodelinq/no-brand-forgery` */
export const noBrandForgeryRule = {
  meta: {
    type: 'problem' as const,
    docs: { description: 'Forbid casting to grid pipeline Branded Types or suppressing typestate checks with @ts-expect-error.' },
    messages: { brandForgeryForbidden: RULE_MESSAGES.brandForgeryForbidden },
    schema: [],
  },
  defaultOptions: [],
  create(context: GridRuleContext) {
    const file = context.filename ?? context.physicalFilename ?? '';
    const isInternalKernel = file.includes('pipeline-kernel') || file.includes('.test.') || file.includes('.test-d.');

    return {
      TSAsExpression(node: LooseAstNode) {
        if (isInternalKernel) return;
        for (const brand of collectBrandNames(node.typeAnnotation)) {
          context.report({ node, messageId: 'brandForgeryForbidden', data: { brand } });
        }
      },
      TSTypeAssertion(node: LooseAstNode) {
        if (isInternalKernel) return;
        for (const brand of collectBrandNames(node.typeAnnotation)) {
          context.report({ node, messageId: 'brandForgeryForbidden', data: { brand } });
        }
      },
      Program() {
        if (isInternalKernel) return;
        const comments = context.sourceCode.getAllComments?.() ?? [];
        const lines = (context.sourceCode.text ?? '').split('\n');
        for (const comment of comments) {
          if (!comment.value.includes('@ts-expect-error')) continue;
          const lineIdx = comment.loc?.start.line ?? 0;
          const nextLine = lines[lineIdx] ?? '';
          if (/\.(withValidator|withBatcher|build)\(/.test(nextLine)) {
            context.report({
              loc: comment.loc
                ? {
                    start: { line: comment.loc.start.line, column: 0 },
                    end: { line: comment.loc.start.line, column: nextLine.length },
                  }
                : undefined,
              messageId: 'brandForgeryForbidden',
              data: { brand: '@ts-expect-error' },
            });
          }
        }
      },
    };
  },
};

/** Rule 4: `@nodelinq/di-contract-sealed-output` */
export const diContractSealedOutputRule = {
  meta: {
    type: 'problem' as const,
    docs: { description: 'Prevent headless Read stages / ViewModelProjectors from injecting DOM nodes or leaking unsealed state.' },
    messages: { sealedOutputViolated: RULE_MESSAGES.sealedOutputViolated },
    schema: [],
  },
  defaultOptions: [],
  create(context: GridRuleContext) {
    let stageDepth = 0;

    function isHeadlessStageObject(node: LooseAstNode): boolean {
      const parent = node.parent;
      if (parent?.type !== 'Property' || getPropName(parent.key) !== 'execute') return false;
      const obj = parent.parent;
      if (!obj || obj.type !== 'ObjectExpression' || !Array.isArray(obj.properties)) return false;
      return obj.properties.some(
        (p) =>
          p.type === 'Property' &&
          getPropName(p.key) === '__stageRank' &&
          typeof (p.value as LooseAstNode | undefined)?.value === 'number',
      );
    }

    return {
      ':function'(node: LooseAstNode) {
        if (isHeadlessStageObject(node)) stageDepth++;
      },
      ':function:exit'(node: LooseAstNode) {
        if (isHeadlessStageObject(node) && stageDepth > 0) stageDepth--;
      },
      MemberExpression(node: LooseAstNode) {
        if (stageDepth === 0) return;
        const objName = getPropName(node.object);
        const propName = getPropName(node.property);
        if (objName === 'document' && (propName === 'createElement' || propName === 'querySelector' || propName === 'body')) {
          context.report({ node, messageId: 'sealedOutputViolated' });
        }
      },
    };
  },
};
