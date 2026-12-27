# Специфікація `packages/eslint-plugin/src/grid-safety-rules.ts`

- **Role**: `CompositionRoot`

## Символи
### `noMutationInRenderCallbackRule`
Правило `@nodelinq/no-mutation-in-render-callback`: забороняє мутації параметрів/замикань і виклики `setStore`/`dispatch`/`commit` у `renderCell`/`renderHeader`/`renderRow`/`renderCard`/`renderPreview`.
### `noDirectStoreBypassRule`
Правило `@nodelinq/no-direct-store-bypass`: забороняє прямі `collection.set/patch/delete/clear` з UI-рендерів/компонентів в обхід `enqueueWrite()`.
### `noUnsafeClipboardHtmlRule`
Правило `@nodelinq/no-unsafe-clipboard-html` (AST-only): блокує `.innerHTML`, `.outerHTML`, `insertAdjacentHTML` і `setHTMLUnsafe` без опції `sanitizer` у парсерах буфера обміну.
### `noUnwrappedProxyInLinqRule`
Правило `@nodelinq/no-unwrapped-proxy-in-linq`: попереджає про передачу реактивного `Store`/Proxy у `$()` без `snapshot()`/`toRaw()`.
### `LooseNode`
Мінімальний інтерфейс AST-вузла для правил безпеки рендеру і буфера обміну.
### `SafetyRuleContext`
Контекст ESLint-правил безпеки `@nodelinq/grid`.
### `getIdentOrLiteral`
Витягує ім’я ідентифікатора або літеральний рядок з AST-вузла.
### `getRootIdentifier`
Повертає кореневий ідентифікатор ланцюжка доступу `MemberExpression`.
### `LooseAstOrNode`
Псевдонім типу для уніфікованого обходу AST-піддерев.
### `isRenderFunction`
Визначає, чи є AST-функція display-only колбеком рендеру (`renderCell`, `renderHeader`, `renderRow`, `renderCard`, `renderPreview`).
### `isUiRenderFunc`
Визначає UI/Grid компонент або функцію рендеру для правила `@nodelinq/no-direct-store-bypass`.
### `isClipboardFn`
Визначає функцію парсингу чи санітизації буфера обміну для правила `@nodelinq/no-unsafe-clipboard-html`.
### `looksReactiveProxy`
Перевіряє AST-вираз або тип на належність до реактивного `Store`/Proxy перед передачею в `$()`.
