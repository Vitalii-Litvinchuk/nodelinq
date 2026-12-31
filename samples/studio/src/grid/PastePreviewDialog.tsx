import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import {
  detectHeaderAndMapColumns,
  parseClipboardPayload,
  prepareClipboardRows,
  type ClipboardColumnMapping,
  type ClipboardSanitizeIssue,
  type ColumnDef,
  type LocaleNumberMode,
  type ParsedClipboardResult,
  type StandardSchemaV1,
} from '@nodelinq/grid';

export type PasteFilterMode = 'all' | 'errors' | 'formula';

export type DialogVisibility = 'open' | 'closed';
export type HeaderMode = 'auto' | 'with-header' | 'no-header';

export interface PastePreviewDialogProps<TRow extends object> {
  readonly dialogState: () => DialogVisibility;
  readonly payload: () => { readonly text?: string; readonly html?: string } | null;
  readonly columns: readonly ColumnDef<TRow>[];
  readonly nextId: () => number;
  readonly schema?: StandardSchemaV1<TRow>;
  readonly onApply: (rows: readonly TRow[]) => void;
  readonly onClose: () => void;
}

/**
 * Interactive preview dialog for multi-format clipboard imports (JSON, NDJSON, Excel/Sheets HTML,
 * RFC 4180 CSV/TSV) with OWASP CWE-1236 formula neutralization, US/EU locale toggle, and inline fixes.
 */
export function PastePreviewDialog<TRow extends object>(props: PastePreviewDialogProps<TRow>) {
  let dialogRef: HTMLDialogElement | undefined;

  const [localeMode, setLocaleMode] = createSignal<LocaleNumberMode>('auto');
  const [headerMode, setHeaderMode] = createSignal<HeaderMode>('auto');
  const [filterMode, setFilterMode] = createSignal<PasteFilterMode>('all');
  const [customMappings, setCustomMappings] = createSignal<readonly ClipboardColumnMapping[] | null>(null);
  const [cellOverrides, setCellOverrides] = createSignal<Record<string, string>>({});
  const [schemaIssues, setSchemaIssues] = createSignal<readonly ClipboardSanitizeIssue[]>([]);

  const parsed = createMemo<ParsedClipboardResult | null>(() => {
    const raw = props.payload();
    if (!raw) return null;
    return parseClipboardPayload(raw);
  });

  const detection = createMemo(() => {
    const p = parsed();
    if (!p) return null;
    return detectHeaderAndMapColumns(p.matrix, props.columns);
  });

  const effectiveHasHeader = createMemo(() => {
    const mode = headerMode();
    if (mode === 'with-header') return true;
    if (mode === 'no-header') return false;
    return detection()?.hasHeader ?? false;
  });

  const effectiveMappings = createMemo<readonly ClipboardColumnMapping[]>(() => {
    return customMappings() ?? detection()?.mappings ?? [];
  });

  const editedDataMatrix = createMemo<readonly (readonly string[])[]>(() => {
    const p = parsed();
    if (!p) return [];
    const dataRows = effectiveHasHeader() ? p.matrix.slice(1) : p.matrix;
    const overrides = cellOverrides();
    return dataRows.map((row: readonly string[], rIdx: number) =>
      row.map((cell: string, cIdx: number) => {
        const key = `${String(rIdx)}:${String(cIdx)}`;
        return key in overrides ? overrides[key]! : cell;
      }),
    );
  });

  const prepared = createMemo(() => {
    return prepareClipboardRows<TRow>(
      editedDataMatrix(),
      effectiveMappings(),
      props.columns,
      localeMode(),
      () => props.nextId(),
    );
  });

  createEffect(
    () => [prepared().rows, props.schema] as const,
    ([rows, schema]) => {
      if (!schema || rows.length === 0) {
        setSchemaIssues([]);
        return;
      }
      let cancelled = false;
      void (async () => {
        const extra: ClipboardSanitizeIssue[] = [];
        for (let i = 0; i < rows.length; i++) {
          const res = await schema['~standard'].validate(rows[i]!);
          if (res.issues) {
            for (const iss of res.issues) {
              extra.push({
                rowIndex: i,
                columnId: iss.path && iss.path.length > 0 ? String(iss.path[0]) : (props.columns[0]?.id ?? 'id'),
                severity: 'error',
                message: iss.message,
              });
            }
          }
        }
        if (!cancelled) setSchemaIssues(extra);
      })();
      return () => {
        cancelled = true;
      };
    },
  );

  const allIssues = createMemo<readonly ClipboardSanitizeIssue[]>(() => [
    ...prepared().issues,
    ...schemaIssues(),
  ]);

  const errorCount = createMemo(
    () => allIssues().filter((i) => i.severity === 'error').length,
  );
  const formulaCount = createMemo(
    () => allIssues().filter((i) => i.severity === 'cwe-1236').length,
  );

  const rowIssuesByIdx = createMemo(() => {
    const map = new Map<number, ClipboardSanitizeIssue[]>();
    for (const iss of allIssues()) {
      const list = map.get(iss.rowIndex) ?? [];
      list.push(iss);
      map.set(iss.rowIndex, list);
    }
    return map;
  });

  const validRows = createMemo<readonly TRow[]>(() => {
    const byIdx = rowIssuesByIdx();
    return prepared().rows.filter((_, idx) => {
      const list = byIdx.get(idx);
      return !list || !list.some((iss) => iss.severity === 'error');
    });
  });

  const visibleRowIndices = createMemo<number[]>(() => {
    const rows = prepared().rows;
    const byIdx = rowIssuesByIdx();
    const mode = filterMode();
    const out: number[] = [];
    for (let i = 0; i < rows.length; i++) {
      const list = byIdx.get(i) ?? [];
      if (mode === 'errors' && !list.some((iss) => iss.severity === 'error')) continue;
      if (mode === 'formula' && !list.some((iss) => iss.severity === 'cwe-1236')) continue;
      out.push(i);
    }
    return out;
  });

  createEffect(
    () => props.dialogState(),
    (visibility) => {
      setCustomMappings(null);
      setHeaderMode('auto');
      setCellOverrides({});
      setFilterMode('all');
      if (!dialogRef) return;
      if (visibility === 'open' && !dialogRef.open) {
        dialogRef.showModal();
      } else if (visibility === 'closed' && dialogRef.open) {
        dialogRef.close();
      }
    },
  );

  const updateMapping = (sourceIndex: number, targetColId: string) => {
    const current = effectiveMappings().map((m) =>
      m.sourceIndex === sourceIndex ? { ...m, targetColumnId: targetColId === '' ? null : targetColId } : m,
    );
    setCustomMappings(current);
  };

  const applyValidRows = () => {
    const valid = validRows();
    if (valid.length === 0) return;
    props.onApply(valid);
    props.onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      class="dg-dialog"
      aria-labelledby="dg-paste-title"
      onClose={props.onClose}
    >
      <div style={{ display: 'flex', 'justify-content': 'space-between', 'align-items': 'center', gap: '12px', 'margin-bottom': '10px' }}>
        <div>
          <h3 id="dg-paste-title" style={{ margin: '0 0 4px', 'font-size': '16px' }}>
            Clipboard Batch Import Preview
          </h3>
          <div style={{ 'font-size': '12px', color: 'var(--ink-muted)' }}>
            Multi-format Excel / Google Sheets / CSV / JSON importer with OWASP CWE-1236 formula defense.
          </div>
        </div>
        <Show when={parsed()}>
          {(p) => <span class="dg-badge dg-badge-accent">{p().format.toUpperCase()}</span>}
        </Show>
      </div>

      <div class="dg-toolbar" style={{ 'margin-bottom': '10px' }}>
        <div class="dg-toolbar-meta">
          <label style={{ display: 'inline-flex', 'align-items': 'center', gap: '6px' }}>
            <input
              type="checkbox"
              checked={effectiveHasHeader()}
              onChange={(e) => setHeaderMode(e.currentTarget.checked ? 'with-header' : 'no-header')}
            />
            Header row
          </label>
          <label style={{ display: 'inline-flex', 'align-items': 'center', gap: '6px' }}>
            Number locale:
            <select
              class="limit-select"
              value={localeMode()}
              onChange={(e) => setLocaleMode(e.currentTarget.value as LocaleNumberMode)}
            >
              <option value="auto">Auto</option>
              <option value="us">US (1,234.56)</option>
              <option value="eu">EU (1 234,56)</option>
            </select>
          </label>
        </div>

        <div style={{ display: 'flex', gap: '6px', 'flex-wrap': 'wrap' }}>
          <button
            type="button"
            class="dg-btn"
            aria-pressed={filterMode() === 'all' ? 'true' : 'false'}
            onClick={() => setFilterMode('all')}
          >
            All ({prepared().rows.length})
          </button>
          <button
            type="button"
            class="dg-btn"
            aria-pressed={filterMode() === 'errors' ? 'true' : 'false'}
            onClick={() => setFilterMode('errors')}
          >
            Errors ({errorCount()})
          </button>
          <button
            type="button"
            class="dg-btn"
            aria-pressed={filterMode() === 'formula' ? 'true' : 'false'}
            onClick={() => setFilterMode('formula')}
          >
            CWE-1236 ({formulaCount()})
          </button>
        </div>
      </div>

      <div style={{ overflow: 'auto', 'max-height': '320px', border: '1px solid var(--line)', 'border-radius': 'var(--radius-inner)' }}>
        <table style={{ width: '100%', 'border-collapse': 'collapse', 'font-size': '12px' }}>
          <thead>
            <tr style={{ background: 'var(--surface-sunken)' }}>
              <th style={{ padding: '6px 8px', 'text-align': 'left', 'border-bottom': '1px solid var(--line)' }}>#</th>
              <For each={effectiveMappings()} keyed={(m) => m.sourceIndex}>
                {(mapping) => (
                  <th style={{ padding: '6px 8px', 'text-align': 'left', 'border-bottom': '1px solid var(--line)' }}>
                    <select
                      class="limit-select"
                      aria-label={`Column ${String(mapping().sourceIndex + 1)} target`}
                      value={mapping().targetColumnId ?? ''}
                      onChange={(e) => updateMapping(mapping().sourceIndex, e.currentTarget.value)}
                    >
                      <option value="">Ignore ({mapping().sourceHeader || `Col ${String(mapping().sourceIndex + 1)}`})</option>
                      <For each={props.columns.filter((c) => c.editable !== false)} keyed={(c) => c.id}>
                        {(col) => <option value={col().id}>{col().label}</option>}
                      </For>
                    </select>
                  </th>
                )}
              </For>
              <th style={{ padding: '6px 8px', 'text-align': 'left', 'border-bottom': '1px solid var(--line)' }}>Status</th>
            </tr>
          </thead>
          <tbody>
            <For each={visibleRowIndices()} keyed={(rIdx) => rIdx}>
              {(rIdx) => {
                const issuesForRow = () => rowIssuesByIdx().get(rIdx()) ?? [];
                const errIssues = () => issuesForRow().filter((iss) => iss.severity === 'error');
                return (
                  <tr style={{ 'border-bottom': '1px solid var(--line)' }}>
                    <td style={{ padding: '6px 8px', 'font-family': 'var(--mono)' }}>{rIdx() + 1}</td>
                    <For each={effectiveMappings()} keyed={(m) => m.sourceIndex}>
                      {(mapping) => {
                        const val = () => editedDataMatrix()[rIdx()]?.[mapping().sourceIndex] ?? '';
                        const hasFormula = () =>
                          mapping().targetColumnId !== null &&
                          issuesForRow().some(
                            (iss) => iss.severity === 'cwe-1236' && iss.columnId === mapping().targetColumnId,
                          );
                        return (
                          <td style={{ padding: '4px 6px' }}>
                            <input
                              type="text"
                              class="dg-inline-input"
                              value={val()}
                              onInput={(e) => {
                                const next = e.currentTarget.value;
                                setCellOverrides((prev) => ({
                                  ...prev,
                                  [`${String(rIdx())}:${String(mapping().sourceIndex)}`]: next,
                                }));
                              }}
                            />
                            <Show when={hasFormula()}>
                              <span class="dg-badge dg-badge-warn" style={{ 'margin-top': '2px' }}>
                                Neutralized (CWE-1236)
                              </span>
                            </Show>
                          </td>
                        );
                      }}
                    </For>
                    <td style={{ padding: '6px 8px' }}>
                      <Show
                        when={errIssues().length > 0}
                        fallback={<span class="dg-badge dg-badge-accent">Valid</span>}
                      >
                        <span class="dg-badge dg-badge-danger">
                          {errIssues().map((e) => e.message).join('; ')}
                        </span>
                      </Show>
                    </td>
                  </tr>
                );
              }}
            </For>
          </tbody>
        </table>
      </div>

      <div style={{ display: 'flex', 'justify-content': 'space-between', 'align-items': 'center', 'margin-top': '12px', gap: '8px' }}>
        <div style={{ 'font-size': '12px', color: 'var(--ink-muted)' }}>
          Ready to import: <strong>{validRows().length}</strong> / {prepared().rows.length} rows
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button type="button" class="dg-btn" onClick={props.onClose}>
            Cancel
          </button>
          <button
            type="button"
            class="dg-btn dg-btn-primary"
            disabled={validRows().length === 0}
            onClick={applyValidRows}
          >
            Apply {validRows().length} Rows (1 Undo Step)
          </button>
        </div>
      </div>
    </dialog>
  );
}
