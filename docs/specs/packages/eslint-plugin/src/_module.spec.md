# Модуль `packages/eslint-plugin/src`

## [MEMORY & RUNTIME SPEC]
- **Allocations**: Однопрохідний AST-візитор ESLint/Oxlint, без тихого autofix (`hasSuggestions: true`, 4 suggestions).
- **Dependencies**: Нуль рантайм-залежностей; опціональний `typescript-eslint` `parserServices` для typed-режиму.
