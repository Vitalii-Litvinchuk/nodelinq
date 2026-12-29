# Специфікація `packages/eslint-plugin/src/subpath-rules.ts`

- **Role**: `Adapter`

## Символи
### `preferSubpathImportRule`
AST-правило з autofix, що пропонує вузькі автономні підшляхи (`@nodelinq/core/collections/ring-buffer`, `@nodelinq/async/channels` тощо).
### `noNullProtoHotPathRule`
AST-правило заборони `Object.create(null)` та `{ __proto__: null }` на гарячих шляхах поза `new Proxy(...)`.
