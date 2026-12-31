import { createSignal, For, onSettled, Show } from 'solid-js';
import type { ValidatedClipboardImport } from '@nodelinq/grid';
import type { TriageRow } from '../../../shared/contracts.ts';

export interface PasteImportModalProps {
  readonly payload: ValidatedClipboardImport<TriageRow> | null;
  readonly sampleRowId: string;
  readonly onParse: (text: string, html?: string) => Promise<void>;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

export function PasteImportModal(props: PasteImportModalProps) {
  const [rawText, setRawText] = createSignal('');

  const cleanedFormulaCount = () =>
    props.payload ? props.payload.issues.filter((i) => i.severity === 'cwe-1236').length : 0;
  const errorCount = () =>
    props.payload ? props.payload.issues.filter((i) => i.severity === 'error').length : 0;

  onSettled(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') props.onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  });

  const loadSample = (): void => {
    const csv = `id,status,decision,note\n${props.sampleRowId},approved,approve,Verified by phone callback`;
    setRawText(csv);
    void props.onParse(csv);
  };

  return (
    <div
      class="cf-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Import CSV updates"
      onClick={(e) => e.target === e.currentTarget && props.onCancel()}
    >
      <div class="cf-modal">
        <div class="cf-modal-header">
          <div>
            <h2 class="cf-title">Import CSV Updates</h2>
            <div class="cf-cell-sub">Paste rows from Excel, Google Sheets, or CSV to update order statuses in bulk.</div>
          </div>
          <button type="button" class="cf-btn cf-btn-sm cf-btn-ghost" onClick={props.onCancel} aria-label="Close">
            ✕
          </button>
        </div>

        <Show when={!props.payload}>
          <label class="cf-field">
            CSV or spreadsheet data
            <textarea
              class="cf-textarea"
              style={{ 'min-height': '130px', 'font-family': 'var(--cf-font-mono)', 'font-size': '12.5px' }}
              placeholder="id,status,decision,note&#10;ORD-000001,approved,approve,Verified customer"
              value={rawText()}
              onInput={(e) => setRawText(e.currentTarget.value)}
            />
          </label>
          <div class="cf-control-group" style={{ 'justify-content': 'space-between' }}>
            <button type="button" class="cf-btn cf-btn-sm" onClick={loadSample}>
              Load example
            </button>
            <div class="cf-control-group">
              <button type="button" class="cf-btn" onClick={props.onCancel}>
                Cancel
              </button>
              <button
                type="button"
                class="cf-btn cf-btn-primary"
                disabled={rawText().trim().length === 0}
                onClick={() => void props.onParse(rawText())}
              >
                Preview rows
              </button>
            </div>
          </div>
        </Show>

        <Show when={props.payload}>
          {(preview) => (
            <>
              <div class="cf-control-group">
                <span class="cf-pill cf-pill-accent">{preview().rows.length} row(s) ready</span>
                <Show when={cleanedFormulaCount() > 0}>
                  <span class="cf-pill cf-pill-warn">
                    {cleanedFormulaCount()} unsafe spreadsheet formula(s) cleaned
                  </span>
                </Show>
                <Show when={errorCount() > 0}>
                  <span class="cf-pill cf-pill-danger">
                    {errorCount()} row issue(s) to review
                  </span>
                </Show>
              </div>

              <div class="cf-grid-scroll" style={{ 'max-height': '280px', border: '1px solid var(--cf-border)', 'border-radius': 'var(--cf-radius-inner)' }}>
                <table class="cf-table">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Status</th>
                      <th>Decision</th>
                      <th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={preview().rows.slice(0, 15)} keyed={(row) => row.id}>
                      {(row) => (
                        <tr>
                          <td class="cf-mono cf-cell-primary">{row().id}</td>
                          <td>{row().status}</td>
                          <td>{row().decision}</td>
                          <td class="cf-truncate">{row().note || '—'}</td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
              </div>

              <div class="cf-control-group" style={{ 'justify-content': 'flex-end' }}>
                <button type="button" class="cf-btn" onClick={props.onCancel}>
                  Cancel
                </button>
                <button
                  type="button"
                  class="cf-btn cf-btn-primary"
                  disabled={preview().rows.length === 0}
                  onClick={props.onConfirm}
                >
                  Apply Updates
                </button>
              </div>
            </>
          )}
        </Show>
      </div>
    </div>
  );
}
