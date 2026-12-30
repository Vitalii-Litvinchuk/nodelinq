# @nodelinq/grid

[![npm version](https://img.shields.io/npm/v/@nodelinq/grid?style=flat-square)](https://www.npmjs.com/package/@nodelinq/grid)
[![npm downloads](https://img.shields.io/npm/dm/@nodelinq/grid?style=flat-square)](https://www.npmjs.com/package/@nodelinq/grid)
[![install size](https://packagephobia.com/badge?p=@nodelinq/grid)](https://packagephobia.com/result?p=@nodelinq/grid)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](https://github.com/Vitalii-Litvinchuk/nodelinq/blob/main/LICENSE)

Headless data grid state, staging overlay, fractional indexing, and clipboard parsing kernel for Node.js 22+ and browser frameworks — zero built-in prototype mutations, zero DOM runtime lock-in.

> This package provides the headless read/write staging state and parsers; pair it with your own renderer (for an adaptive Solid 2.0 reference UI using `@tanstack/virtual-core`, see [`samples/studio`](https://github.com/Vitalii-Litvinchuk/nodelinq/tree/main/samples/studio)).

## Installation

```bash
npm install @nodelinq/core @nodelinq/grid
```

## Usage

```ts
import {
  createCoreSourceAdapter,
  createGridPipelineBuilder,
  createStagingOverlay,
  defineBatchStagingStage,
  defineSanitizerStage,
  defineValidatorStage,
  generateKeyBetween,
  parseClipboardPayload,
} from '@nodelinq/grid';

interface OrderRow {
  readonly id: number;
  readonly customer: string;
  readonly totalCents: number;
}

const rows: OrderRow[] = [{ id: 1, customer: 'Ada', totalCents: 1500 }];
const overlay = createStagingOverlay<OrderRow>();

const engine = createGridPipelineBuilder<OrderRow>(overlay)
  .withSource(createCoreSourceAdapter(() => rows))
  .withSanitizer(
    defineSanitizerStage('trim', (batch) =>
      batch.map((m) =>
        m.kind === 'cell' && typeof m.nextValue === 'string'
          ? { ...m, nextValue: m.nextValue.trim() }
          : m,
      ),
    ),
  )
  .withValidator(
    defineValidatorStage('non-negative', (batch) => {
      for (const m of batch) {
        if (m.kind === 'cell' && m.columnId === 'totalCents' && Number(m.nextValue) < 0) {
          throw new RangeError('totalCents must be >= 0');
        }
      }
      return batch;
    }),
  )
  .withBatcher(
    defineBatchStagingStage('stage', (batch) => {
      for (const m of batch) {
        if (m.kind === 'cell') overlay.stageCell(m.rowId, m.columnId, null, m.nextValue);
      }
      return { applied: batch.length, summary: overlay.getSummary() };
    }),
  )
  .build();

await engine.enqueueWrite([
  { kind: 'cell', rowId: 1, columnId: 'customer', nextValue: '  Grace Hopper  ' },
]);

const view = engine.executeRead(); // Frozen snapshot with dirty overlay merged
console.log(view.rows[0]?.data.customer); // "Grace Hopper"
engine.overlay.undo(); // Revert staged edit cleanly

// Fractional indexing for O(1) drag-and-drop rank updates:
const midpointRank = generateKeyBetween('a0', 'a1');

// Multi-format clipboard parser (JSON, NDJSON, Google Sheets / Excel HTML, RFC 4180 CSV/TSV):
const parsed = parseClipboardPayload({ text: 'id,customer\n2,"Alan Turing"' });
```

## Features

- **Typestate & sealed write pipeline**: compile-time builder order (`Source` + `Sanitizer -> Validator -> BatchStaging`) paired with runtime `sealGridStages()` checks against identity/no-op stubs and sealed `engine.overlay` access so edits always pass through sanitization and validation.
- **`StagingOverlay` Unit of Work**: cell-level `{ before, after }` deltas, inverse `undo()` / `redo()`, atomic batch-paste undo, HTTP `207` partial commit reconciliation (`applyPartialCommit`), and 3-way `rebaseOverBase()`.
- **Base-62 fractional indexing**: `generateKeyBetween`, `generateNKeysBetween`, `compareRankedRows`, and `needsRebalance`.
- **Smart `Ctrl+V` clipboard parser & sanitizer**: JSON/NDJSON, Excel/Google Sheets HTML tables (`data-sheets-value` preservation), RFC 4180 CSV/TSV with BOM and `sep=`, OWASP `CWE-1236` formula injection detection (`neutralizeFormulaCell`), US/EU number inference, and optional Standard Schema v1 validation.
- **DI container & read-only context traps**: `createGridContainer()`, `createLiveSourceAdapter()`, and `createReadOnlyContextTrap()` (`GridRenderMutationError` in dev mode).

## Tree-Shakeable Subpaths

Import only the clipboard parser or fractional indexing utilities without pulling the pipeline kernel:

```ts
import { parseClipboardPayload } from '@nodelinq/grid/clipboard';
import { generateKeyBetween } from '@nodelinq/grid/fractional';
```
