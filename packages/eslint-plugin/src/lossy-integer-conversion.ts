/**
 * ESLint v9+ and Oxlint JS Plugin rule: `lossy-integer-conversion`.
 * Warns on fractional projections or out-of-range literals flowing into integer
 * TypedArray / Buffer shapes unless rounded explicitly or guarded with .numeric(...).
 *
 * Supports both:
 *  - Typed mode (when `typescript-eslint` parserServices provide a TS program)
 *  - Untyped heuristic mode (for plain JS and Oxlint JS plugins)
 *
 * Never applies silent autofix; offers four explicit ESLint Suggestions instead.
 */

import {
  FLOAT_CTORS,
  INTEGER_BOUNDS,
  INTEGER_CTORS,
  RISKY_MATH_METHODS,
  RULE_MESSAGES,
  SAFE_MATH_METHODS,
  SUGGESTION_POLICIES,
} from './config.ts';

export interface RuleOptions {
  readonly strictOverflow?: boolean;
  readonly strictFloat?: boolean;
  readonly untypedHeuristics?: 'on' | 'off';
}

export interface AstNode {
  readonly type: string;
  readonly parent?: AstNode;
  readonly callee?: AstNode;
  readonly object?: AstNode;
  readonly property?: AstNode;
  readonly name?: string;
  readonly value?: unknown;
  readonly operator?: string;
  readonly argument?: AstNode;
  readonly left?: AstNode;
  readonly right?: AstNode;
  readonly body?: AstNode | readonly AstNode[];
  readonly arguments?: readonly AstNode[];
  readonly id?: AstNode;
  readonly init?: AstNode;
  readonly computed?: boolean;
  readonly range?: readonly [number, number];
}

interface TargetKind {
  readonly ctorName: string;
}

export interface RuleContextLike {
  readonly options: readonly [RuleOptions?];
  readonly sourceCode: {
    readonly parserServices?: {
      readonly program?: {
        getTypeChecker(): {
          getTypeAtLocation(node: unknown): unknown;
          typeToString(type: unknown): string;
        };
      };
      readonly esTreeNodeToTSNodeMap?: {
        get(node: AstNode): unknown;
      };
    };
    getScope?(node: AstNode): {
      variables: readonly { name: string; defs: readonly { node?: AstNode }[] }[];
      upper?: unknown;
    };
  };
  report(descriptor: {
    node: AstNode;
    messageId: string;
    data?: Record<string, string>;
    suggest?: readonly {
      messageId: string;
      data?: Record<string, string>;
      fix(fixer: { insertTextAfter(node: AstNode, text: string): unknown }): unknown;
    }[];
  }): void;
}

const INSPECTED_METHODS = new Set(['select', 'selectMany', 'zip']);

/** ESLint v9+ and Oxlint-compatible rule definition for `lossy-integer-conversion`. */
export const lossyIntegerConversionRule = {
  meta: {
    type: 'problem' as const,
    docs: {
      description:
        'Warn on potential fractional truncation or range overflow when projecting into integer TypedArray or Buffer LINQ shapes.',
    },
    hasSuggestions: true,
    schema: [
      {
        type: 'object',
        properties: {
          strictOverflow: { type: 'boolean' },
          strictFloat: { type: 'boolean' },
          untypedHeuristics: { enum: ['on', 'off'] },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      lossyConversion: RULE_MESSAGES.lossyConversion,
      suggestPolicy: RULE_MESSAGES.suggestPolicy,
    },
  },
  create(context: RuleContextLike) {
    const opts = context.options[0] ?? {};
    const strictOverflow = opts.strictOverflow === true;
    const strictFloat = opts.strictFloat === true;
    const allowUntyped = opts.untypedHeuristics !== 'off';

    return {
      CallExpression(node: AstNode): void {
        if (node.callee?.type !== 'MemberExpression' || node.callee.computed) {
          return;
        }
        const methodName = node.callee.property?.name;
        if (methodName === undefined || !INSPECTED_METHODS.has(methodName)) {
          return;
        }
        const receiver = node.callee.object;
        if (receiver === undefined) {
          return;
        }
        if (hasExplicitNumericPolicy(node)) {
          return;
        }

        const target = getIntegerTargetName(receiver, context, strictFloat, allowUntyped);
        if (target === undefined) {
          return;
        }
        const args = node.arguments ?? [];
        const callbackArg = methodName === 'zip' ? args[1] : args[0];
        if (callbackArg === undefined) {
          return;
        }
        if (!isCallbackRisky(callbackArg, target.ctorName, strictOverflow)) {
          return;
        }

        context.report({
          node,
          messageId: 'lossyConversion',
          data: { target: target.ctorName },
          suggest: buildSuggestions(node),
        });
      },
    };
  },
};

function getIntegerTargetName(
  node: AstNode,
  context: RuleContextLike,
  strictFloat: boolean,
  allowUntyped: boolean,
): TargetKind | undefined {
  const typed = detectTypedTarget(node, context, strictFloat);
  if (typed !== undefined) {
    return typed;
  }
  if (!allowUntyped) {
    return undefined;
  }
  return detectUntypedTarget(node, context, strictFloat, 0);
}

function detectTypedTarget(
  node: AstNode,
  context: RuleContextLike,
  strictFloat: boolean,
): TargetKind | undefined {
  const services = context.sourceCode.parserServices;
  if (!services?.program || !services.esTreeNodeToTSNodeMap) {
    return undefined;
  }
  const tsNode = services.esTreeNodeToTSNodeMap.get(node);
  if (tsNode === undefined) {
    return undefined;
  }
  const checker = services.program.getTypeChecker();
  const typeText = checker.typeToString(checker.getTypeAtLocation(tsNode));
  if (typeText.includes('IntegerTypedSeq')) {
    return extractCtorFromTypeText(typeText, strictFloat) ?? { ctorName: 'IntegerTypedArray' };
  }
  if (typeText.includes('BufferShape')) {
    return { ctorName: 'Buffer' };
  }
  return extractCtorFromTypeText(typeText, strictFloat);
}

function extractCtorFromTypeText(typeText: string, strictFloat: boolean): TargetKind | undefined {
  for (const name of INTEGER_CTORS) {
    if (typeText.includes(name)) {
      return { ctorName: name };
    }
  }
  if (strictFloat) {
    for (const name of FLOAT_CTORS) {
      if (typeText.includes(name)) {
        return { ctorName: name };
      }
    }
  }
  return undefined;
}

function isTrackedCtorName(name: string | undefined, strictFloat: boolean): string | undefined {
  if (name === undefined) {
    return undefined;
  }
  if (INTEGER_CTORS.has(name)) {
    return name;
  }
  if (strictFloat && FLOAT_CTORS.has(name)) {
    return name;
  }
  return undefined;
}

function detectUntypedTarget(
  node: AstNode,
  context: RuleContextLike,
  strictFloat: boolean,
  depth: number,
): TargetKind | undefined {
  if (depth > 8) {
    return undefined;
  }
  if (node.type === 'NewExpression') {
    const tracked = isTrackedCtorName(node.callee?.name, strictFloat);
    return tracked ? { ctorName: tracked } : undefined;
  }
  if (node.type === 'MemberExpression' && !node.computed && node.property?.name === '$' && node.object) {
    return detectUntypedTarget(node.object, context, strictFloat, depth + 1);
  }
  if (node.type === 'CallExpression') {
    if (
      node.callee?.type === 'MemberExpression' &&
      node.callee.object?.name === 'Buffer' &&
      (node.callee.property?.name === 'from' || node.callee.property?.name === 'alloc' || node.callee.property?.name === 'allocUnsafe')
    ) {
      return { ctorName: 'Buffer' };
    }
    if (node.callee?.type === 'Identifier' && (node.callee.name === '$' || node.callee.name === 'asEnumerable')) {
      const first = node.arguments?.[0];
      return first ? detectUntypedTarget(first, context, strictFloat, depth + 1) : undefined;
    }
    if (node.callee?.type === 'MemberExpression' && !node.callee.computed) {
      const method = node.callee.property?.name;
      if (method === 'as' || method === 'to') {
        const tracked = isTrackedCtorName(node.arguments?.[0]?.name, strictFloat);
        return tracked ? { ctorName: tracked } : undefined;
      }
      if (method === 'asEnumerable' || method === 'where' || method === 'select' || method === 'skip' || method === 'take' || method === 'reverse' || method === 'orderBy' || method === 'orderByDescending' || method === 'distinct' || method === 'numeric') {
        return node.callee.object ? detectUntypedTarget(node.callee.object, context, strictFloat, depth + 1) : undefined;
      }
    }
  }
  if (node.type === 'Identifier' && node.name !== undefined && context.sourceCode.getScope) {
    const init = resolveConstInit(node.name, node, context);
    if (init !== undefined) {
      return detectUntypedTarget(init, context, strictFloat, depth + 1);
    }
  }
  return undefined;
}

function resolveConstInit(name: string, node: AstNode, context: RuleContextLike): AstNode | undefined {
  let scope = context.sourceCode.getScope?.(node) as
    | { variables: readonly { name: string; defs: readonly { node?: AstNode }[] }[]; upper?: unknown }
    | undefined;
  while (scope !== undefined) {
    for (let i = 0; i < scope.variables.length; i++) {
      const variable = scope.variables[i]!;
      if (variable.name === name) {
        const defNode = variable.defs[0]?.node;
        if (defNode?.type === 'VariableDeclarator' && defNode.init) {
          return defNode.init;
        }
        return undefined;
      }
    }
    scope = scope.upper as typeof scope;
  }
  return undefined;
}

function hasExplicitNumericPolicy(callNode: AstNode): boolean {
  let current: AstNode | undefined = callNode;
  while (current?.parent) {
    const parent: AstNode = current.parent;
    if (
      parent.type === 'MemberExpression' &&
      !parent.computed &&
      parent.object === current &&
      parent.property?.name === 'numeric' &&
      parent.parent?.type === 'CallExpression'
    ) {
      const policyArg = parent.parent.arguments?.[0];
      if (policyArg?.type === 'Literal' && policyArg.value !== 'native') {
        return true;
      }
    }
    if (parent.type === 'MemberExpression' && parent.object === current) {
      current = parent.parent?.type === 'CallExpression' ? parent.parent : parent;
      continue;
    }
    break;
  }
  return false;
}

function isCallbackRisky(callback: AstNode, ctorName: string, strictOverflow: boolean): boolean {
  if (callback.type !== 'ArrowFunctionExpression' && callback.type !== 'FunctionExpression') {
    return false;
  }
  const body = callback.body;
  if (body === undefined || Array.isArray(body)) {
    return false;
  }
  return isRiskyExpression(body as AstNode, ctorName, strictOverflow);
}

function isCallResultSafeInteger(expr: AstNode): boolean {
  if (expr.type === 'CallExpression' && expr.callee?.type === 'MemberExpression') {
    if (expr.callee.object?.name === 'Math' && expr.callee.property?.name && SAFE_MATH_METHODS.has(expr.callee.property.name)) {
      return true;
    }
    if (expr.callee.object?.name === 'Number' && expr.callee.property?.name === 'parseInt') {
      return true;
    }
  }
  if (expr.type === 'CallExpression' && expr.callee?.name === 'parseInt') {
    return true;
  }
  if (expr.type === 'BinaryExpression' && (expr.operator === '|' || expr.operator === '>>>' || expr.operator === '>>' || expr.operator === '<<')) {
    return true;
  }
  return false;
}

function isRiskyExpression(expr: AstNode, ctorName: string, strictOverflow: boolean): boolean {
  if (isCallResultSafeInteger(expr)) {
    return false;
  }
  if (expr.type === 'Literal' && typeof expr.value === 'number') {
    if (!Number.isInteger(expr.value)) {
      return true;
    }
    const bounds = INTEGER_BOUNDS[ctorName];
    if (bounds !== undefined && (expr.value < bounds.min || expr.value > bounds.max)) {
      return true;
    }
    return false;
  }
  if (expr.type === 'UnaryExpression' && expr.operator === '-' && expr.argument?.type === 'Literal' && typeof expr.argument.value === 'number') {
    const val = -expr.argument.value;
    if (!Number.isInteger(val)) {
      return true;
    }
    const bounds = INTEGER_BOUNDS[ctorName];
    return bounds !== undefined && (val < bounds.min || val > bounds.max);
  }
  if (expr.type === 'BinaryExpression') {
    if (expr.operator === '/') {
      return true;
    }
    if (expr.operator === '**' && expr.right?.type === 'UnaryExpression' && expr.right.operator === '-') {
      return true;
    }
    if (expr.operator === '*') {
      if (isFractionalLiteral(expr.left) || isFractionalLiteral(expr.right)) {
        return true;
      }
    }
    if (strictOverflow && (expr.operator === '+' || expr.operator === '-' || expr.operator === '*')) {
      return true;
    }
    return (
      (expr.left ? isRiskyExpression(expr.left, ctorName, strictOverflow) : false) ||
      (expr.right ? isRiskyExpression(expr.right, ctorName, strictOverflow) : false)
    );
  }
  if (expr.type === 'CallExpression') {
    if (
      expr.callee?.type === 'MemberExpression' &&
      expr.callee.object?.name === 'Math' &&
      expr.callee.property?.name !== undefined &&
      RISKY_MATH_METHODS.has(expr.callee.property.name)
    ) {
      return true;
    }
    if (expr.callee?.name === 'parseFloat' || (expr.callee?.object?.name === 'Number' && expr.callee.property?.name === 'parseFloat')) {
      return true;
    }
  }
  return false;
}

function isFractionalLiteral(node: AstNode | undefined): boolean {
  if (node === undefined) {
    return false;
  }
  if (node.type === 'Literal' && typeof node.value === 'number') {
    return !Number.isInteger(node.value);
  }
  if (node.type === 'UnaryExpression' && node.operator === '-' && node.argument?.type === 'Literal' && typeof node.argument.value === 'number') {
    return !Number.isInteger(node.argument.value);
  }
  return false;
}

function buildSuggestions(node: AstNode) {
  return SUGGESTION_POLICIES.map((policy) => ({
    messageId: 'suggestPolicy',
    data: { policy },
    fix(fixer: { insertTextAfter(target: AstNode, text: string): unknown }) {
      return fixer.insertTextAfter(node, `.numeric('${policy}')`);
    },
  }));
}
