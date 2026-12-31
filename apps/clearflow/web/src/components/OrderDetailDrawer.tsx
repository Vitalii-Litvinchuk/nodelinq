import { createEffect, createSignal, For, onSettled, Show } from 'solid-js';
import {
  ExecutionSource,
  RequestPhase,
  type OrderStatusKind,
  type RequestPhaseKind,
  type TriageDecisionKind,
} from '../../../shared/config.ts';
import type { ClearedOrderRecord } from '../../../shared/contracts.ts';
import {
  formatExactUsdFromCents,
  formatMerchantName,
  riskColor,
  STATUS_LABELS,
  statusPillClass,
} from '../lib/presentation.ts';

export interface OrderDetailDrawerProps {
  readonly order: ClearedOrderRecord;
  readonly savePhase: RequestPhaseKind;
  readonly onSave: (patch: {
    readonly id: string;
    readonly status: OrderStatusKind;
    readonly decision: TriageDecisionKind;
    readonly note: string;
  }) => Promise<void>;
  readonly onClose: () => void;
}

const FLAG_DESCRIPTIONS: Readonly<Record<string, string>> = {
  'sanctioned-country': 'Order originates from a restricted country or region.',
  'unsupported-currency': 'Payment currency is outside the standard supported list.',
  'high-risk-bin': 'Card issuer prefix has elevated chargeback history.',
  'blocked-term': 'Order note contains suspicious payment instructions.',
  'control-chars': 'Hidden control characters were stripped from customer text.',
  'toxic-byte': 'Unexpected binary bytes were detected in the request.',
  'toxic-byte-simd': 'Unexpected binary bytes were detected in the request.',
};

export function OrderDetailDrawer(props: OrderDetailDrawerProps) {
  const [status, setStatus] = createSignal<OrderStatusKind>(props.order.status);
  const [decision, setDecision] = createSignal<TriageDecisionKind>(props.order.decision);
  const [note, setNote] = createSignal(props.order.note);

  createEffect(
    () => props.order.id,
    () => {
      setStatus(props.order.status);
      setDecision(props.order.decision);
      setNote(props.order.note);
    },
  );

  onSettled(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') props.onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  });

  const riskReasons = () => {
    const list = props.order.scanFlags.map((flag) => FLAG_DESCRIPTIONS[flag] ?? flag);
    if (props.order.executionSource === ExecutionSource.LocalFallback) {
      list.push('Automatic check was completed locally while the payment partner was unreachable.');
    }
    return list;
  };

  const riskPct = () => Math.round(props.order.riskScore * 100);

  const quickAction = (nextStatus: OrderStatusKind, nextDecision: TriageDecisionKind): void => {
    setStatus(nextStatus);
    setDecision(nextDecision);
    void props.onSave({
      id: props.order.id,
      status: nextStatus,
      decision: nextDecision,
      note: note().trim(),
    });
  };

  return (
    <div
      class="cf-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Order ${props.order.id} details`}
      onClick={(e) => e.target === e.currentTarget && props.onClose()}
    >
      <aside class="cf-drawer">
        <div class="cf-drawer-header">
          <div>
            <div style={{ display: 'flex', 'align-items': 'center', gap: '8px', 'flex-wrap': 'wrap' }}>
              <h2 class="cf-title cf-mono">{props.order.id}</h2>
              <span class={statusPillClass(props.order.status)}>
                {STATUS_LABELS[props.order.status]}
              </span>
            </div>
            <div class="cf-cell-sub" style={{ 'margin-top': '4px' }}>
              {formatExactUsdFromCents(props.order.usdCents)} USD · {formatMerchantName(props.order.merchantId)}
            </div>
          </div>
          <button type="button" class="cf-btn cf-btn-sm cf-btn-ghost" onClick={props.onClose} aria-label="Close details">
            ✕
          </button>
        </div>

        <div class="cf-section">
          <div style={{ display: 'flex', 'justify-content': 'space-between', 'align-items': 'baseline' }}>
            <h3 class="cf-section-title">Risk Score</h3>
            <strong class="cf-mono" style={{ color: riskColor(props.order.riskScore), 'font-size': '15px' }}>
              {riskPct()} / 100
            </strong>
          </div>
          <div class="cf-gauge" aria-hidden="true">
            <div
              class="cf-gauge-fill"
              style={{
                width: `${String(riskPct())}%`,
                background: riskColor(props.order.riskScore),
              }}
            />
          </div>
          <Show
            when={riskReasons().length > 0}
            fallback={<span class="cf-cell-sub">No automated risk flags raised for this order.</span>}
          >
            <div class="cf-flag-list">
              <For each={riskReasons()} keyed={(reason) => reason}>
                {(reason) => <div class="cf-flag-item">• {reason()}</div>}
              </For>
            </div>
          </Show>
        </div>

        <div class="cf-section">
          <h3 class="cf-section-title">Order Details</h3>
          <div class="cf-detail-grid">
            <div class="cf-detail-item">
              <span class="cf-detail-label">Customer</span>
              <span class="cf-detail-value">{props.order.customerName}</span>
            </div>
            <div class="cf-detail-item">
              <span class="cf-detail-label">Country</span>
              <span class="cf-detail-value cf-mono">{props.order.country}</span>
            </div>
            <div class="cf-detail-item">
              <span class="cf-detail-label">Amount</span>
              <span class="cf-detail-value cf-mono">
                {formatExactUsdFromCents(props.order.amountCents)} {props.order.currency}
              </span>
            </div>
            <div class="cf-detail-item">
              <span class="cf-detail-label">Processing Fee</span>
              <span class="cf-detail-value cf-mono">{formatExactUsdFromCents(props.order.feeCents)}</span>
            </div>
            <div class="cf-detail-item">
              <span class="cf-detail-label">Merchant</span>
              <span class="cf-detail-value">{formatMerchantName(props.order.merchantId)}</span>
            </div>
            <div class="cf-detail-item">
              <span class="cf-detail-label">Updated</span>
              <span class="cf-detail-value">
                {new Date(props.order.updatedAtMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          </div>
        </div>

        <div class="cf-section">
          <h3 class="cf-section-title">Review Decision</h3>
          <div class="cf-form-grid">
            <label class="cf-field">
              Status
              <select
                class="cf-select"
                value={status()}
                onChange={(e) => setStatus(e.currentTarget.value as OrderStatusKind)}
              >
                <option value="review">Needs review</option>
                <option value="flagged">Flagged</option>
                <option value="approved">Approved</option>
                <option value="blocked">Blocked</option>
              </select>
            </label>
            <label class="cf-field">
              Action
              <select
                class="cf-select"
                value={decision()}
                onChange={(e) => setDecision(e.currentTarget.value as TriageDecisionKind)}
              >
                <option value="approve">Approve payment</option>
                <option value="hold">Hold for review</option>
                <option value="escalate">Escalate to lead</option>
                <option value="reject">Reject payment</option>
              </select>
            </label>
          </div>

          <label class="cf-field">
            Reviewer Note
            <textarea
              class="cf-textarea"
              placeholder="Record verification details or reason for decision…"
              value={note()}
              onInput={(e) => setNote(e.currentTarget.value)}
            />
          </label>

          <div class="cf-control-group" style={{ 'justify-content': 'space-between', 'margin-top': '4px' }}>
            <div class="cf-control-group">
              <button
                type="button"
                class="cf-btn cf-btn-ok"
                disabled={props.savePhase === RequestPhase.Busy}
                onClick={() => quickAction('approved', 'approve')}
              >
                Approve
              </button>
              <button
                type="button"
                class="cf-btn cf-btn-danger"
                disabled={props.savePhase === RequestPhase.Busy}
                onClick={() => quickAction('blocked', 'reject')}
              >
                Block
              </button>
            </div>
            <button
              type="button"
              class="cf-btn cf-btn-primary"
              disabled={props.savePhase === RequestPhase.Busy}
              onClick={() =>
                void props.onSave({
                  id: props.order.id,
                  status: status(),
                  decision: decision(),
                  note: note().trim(),
                })
              }
            >
              {props.savePhase === RequestPhase.Busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
