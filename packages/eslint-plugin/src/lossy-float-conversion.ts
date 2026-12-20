/**
 * ESLint v9+ and Oxlint JS Plugin rule: `lossy-float-conversion`.
 * Warns on `.to(Float16Array | Float32Array)` calls that omit an explicit
 * `{ strictFloat: 'warn' | 'ignore' }` option.
 * Never mutates data or applies silent autofix — provides explicit Suggestions only.
 */

import { FLOAT_CTORS, RULE_MESSAGES } from './config.ts';
import type { AstNode, RuleContextLike } from './lossy-integer-conversion.ts';

function hasStrictFloatOption(node: AstNode): boolean {
  const args = node.arguments ?? [];
  if (args.length < 2) {
    return false;
  }
  const opts = args[1] as AstNode & { readonly properties?: readonly AstNode[] };
  if (opts?.type !== 'ObjectExpression' || !Array.isArray(opts.properties)) {
    return false;
  }
  for (let i = 0; i < opts.properties.length; i++) {
    const prop = opts.properties[i] as AstNode & { readonly key?: AstNode };
    if (prop?.type !== 'Property' || prop.computed) {
      continue;
    }
    const keyName = prop.key?.type === 'Identifier' ? prop.key.name : prop.key?.value;
    if (keyName === 'strictFloat') {
      return true;
    }
  }
  return false;
}

/** ESLint v9+ and Oxlint-compatible rule definition for `lossy-float-conversion`. */
export const lossyFloatConversionRule = {
  meta: {
    type: 'suggestion' as const,
    docs: {
      description:
        'Require explicit { strictFloat: "warn" | "ignore" } when lowering @nodelinq pipelines into Float16Array or Float32Array.',
    },
    hasSuggestions: true,
    schema: [],
    messages: {
      lossyFloat: RULE_MESSAGES.lossyFloat,
      suggestFloatOption: RULE_MESSAGES.suggestFloatOption,
    },
  },
  create(context: RuleContextLike) {
    return {
      CallExpression(node: AstNode): void {
        if (node.callee?.type !== 'MemberExpression' || node.callee.computed) {
          return;
        }
        const propName = node.callee.property?.type === 'Identifier' ? node.callee.property.name : undefined;
        if (propName !== 'to') {
          return;
        }
        const args = node.arguments ?? [];
        const targetArg = args[0];
        if (targetArg?.type !== 'Identifier' || typeof targetArg.name !== 'string') {
          return;
        }
        if (!FLOAT_CTORS.has(targetArg.name)) {
          return;
        }
        if (hasStrictFloatOption(node)) {
          return;
        }

        const hasOptsArg = args.length >= 2;
        const suggest = hasOptsArg
          ? undefined
          : (['warn', 'ignore'] as const).map((mode) => ({
              messageId: 'suggestFloatOption',
              data: { mode },
              fix(fixer: { insertTextAfter(target: AstNode, text: string): unknown }) {
                return fixer.insertTextAfter(targetArg, `, { strictFloat: '${mode}' }`);
              },
            }));

        context.report({
          node,
          messageId: 'lossyFloat',
          data: { target: targetArg.name },
          ...(suggest ? { suggest } : {}),
        });
      },
    };
  },
};
