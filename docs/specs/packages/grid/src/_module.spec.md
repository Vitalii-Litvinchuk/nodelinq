# Модуль `packages/grid/src`

Headless DI-ядро Data Grid (`@nodelinq/grid`) поверх `@nodelinq/core`: Typestate-конвеєр, `StagingOverlay` (Unit of Work + Undo/Redo), дробова індексація та розумний `Ctrl+V` парсер.

## [MEMORY & RUNTIME SPEC]
- Runtime: Node.js 24+ & Browser ESM (`erasableSyntaxOnly: true`, zero DOM runtime lock-in)
- Dependencies: лише `@nodelinq/core`
- File roles: `Contract` (`contracts.ts`), `Config` (`config.ts`), `CompositionRoot` (`fractional-index.ts`, `staging-overlay.ts`, `pipeline-kernel.ts`, `clipboard-sanitizer.ts`, `clipboard-parser.ts`, `index.ts`)
