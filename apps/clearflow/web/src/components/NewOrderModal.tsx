import { createSignal, For, onSettled, Show } from 'solid-js';
import { CustomerTier, RequestPhase, type CustomerTierKind, type RequestPhaseKind } from '../../../shared/config.ts';
import type { RawOrderInput } from '../../../shared/contracts.ts';

export interface NewOrderModalProps {
  readonly submissionPhase: RequestPhaseKind;
  readonly onSubmit: (order: RawOrderInput) => Promise<void>;
  readonly onClose: () => void;
}

const MERCHANTS = [
  { id: 'm-acme', label: 'Acme' },
  { id: 'm-nordic', label: 'Nordic' },
  { id: 'm-solaris', label: 'Solaris' },
  { id: 'm-atlas', label: 'Atlas' },
  { id: 'm-kestrel', label: 'Kestrel' },
  { id: 'm-vortex', label: 'Vortex' },
] as const;

const COUNTRIES = ['US', 'DE', 'GB', 'UA', 'PL', 'CA', 'FR', 'NL'] as const;
const CURRENCIES = ['USD', 'EUR', 'GBP', 'UAH', 'PLN', 'CAD', 'JPY'] as const;

export function NewOrderModal(props: NewOrderModalProps) {
  const [customerName, setCustomerName] = createSignal('');
  const [email, setEmail] = createSignal('');
  const [merchantId, setMerchantId] = createSignal('m-acme');
  const [country, setCountry] = createSignal('US');
  const [currency, setCurrency] = createSignal('USD');
  const [amount, setAmount] = createSignal('245.00');
  const [tier, setTier] = createSignal<CustomerTierKind>(CustomerTier.Standard);
  const [note, setNote] = createSignal('');
  const [validationError, setValidationError] = createSignal<string | null>(null);

  onSettled(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') props.onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  });

  const handleSubmit = (e: SubmitEvent): void => {
    e.preventDefault();
    const cleanName = customerName().trim();
    const parsedAmount = Number(amount());
    if (cleanName.length < 2) {
      setValidationError('Please enter a customer name.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setValidationError('Please enter a valid positive order amount.');
      return;
    }
    setValidationError(null);

    const nowMs = Date.now();
    const id = `ORD-M${String(nowMs).slice(-5)}`;
    const amountCents = Math.round(parsedAmount * 100);
    const order: RawOrderInput = {
      id,
      merchantId: merchantId(),
      customerName: cleanName,
      email: email().trim() || `${cleanName.toLowerCase().replace(/\s+/g, '.')}@example.com`,
      country: country(),
      currency: currency(),
      amountCents,
      binPrefix: '411111',
      itemCount: 1,
      tier: tier(),
      note: note().trim(),
      createdAtMs: nowMs,
      items: [{ sku: `SKU-${merchantId().toUpperCase()}`, unitPriceCents: amountCents, qty: 1 }],
    };
    void props.onSubmit(order);
  };

  return (
    <div
      class="cf-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="New order"
      onClick={(e) => e.target === e.currentTarget && props.onClose()}
    >
      <form class="cf-modal" onSubmit={handleSubmit}>
        <div class="cf-modal-header">
          <div>
            <h2 class="cf-title">New Order</h2>
            <div class="cf-cell-sub">Submit a transaction for automatic risk scoring and review.</div>
          </div>
          <button type="button" class="cf-btn cf-btn-sm cf-btn-ghost" onClick={props.onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <Show when={validationError()}>
          <div class="cf-banner">{validationError()}</div>
        </Show>

        <div class="cf-form-grid">
          <label class="cf-field">
            Customer name
            <input
              type="text"
              class="cf-input"
              placeholder="e.g. Olena Kovalenko"
              value={customerName()}
              onInput={(e) => setCustomerName(e.currentTarget.value)}
            />
          </label>
          <label class="cf-field">
            Email (optional)
            <input
              type="email"
              class="cf-input"
              placeholder="customer@example.com"
              value={email()}
              onInput={(e) => setEmail(e.currentTarget.value)}
            />
          </label>
          <label class="cf-field">
            Amount
            <input
              type="number"
              class="cf-input"
              step="0.01"
              min="0.01"
              value={amount()}
              onInput={(e) => setAmount(e.currentTarget.value)}
            />
          </label>
          <label class="cf-field">
            Currency
            <select class="cf-select" value={currency()} onChange={(e) => setCurrency(e.currentTarget.value)}>
              <For each={CURRENCIES} keyed={(c) => c}>{(c) => <option value={c()}>{c()}</option>}</For>
            </select>
          </label>
          <label class="cf-field">
            Country
            <select class="cf-select" value={country()} onChange={(e) => setCountry(e.currentTarget.value)}>
              <For each={COUNTRIES} keyed={(c) => c}>{(c) => <option value={c()}>{c()}</option>}</For>
            </select>
          </label>
          <label class="cf-field">
            Merchant
            <select class="cf-select" value={merchantId()} onChange={(e) => setMerchantId(e.currentTarget.value)}>
              <For each={MERCHANTS} keyed={(m) => m.id}>{(m) => <option value={m().id}>{m().label}</option>}</For>
            </select>
          </label>
        </div>

        <label class="cf-field">
          Note (optional)
          <textarea
            class="cf-textarea"
            placeholder="Delivery context or review note…"
            value={note()}
            onInput={(e) => setNote(e.currentTarget.value)}
          />
        </label>

        <label style={{ display: 'inline-flex', 'align-items': 'center', gap: '8px', 'font-size': '13px' }}>
          <input
            type="checkbox"
            checked={tier() === CustomerTier.Vip}
            onChange={(e) => setTier(e.currentTarget.checked ? CustomerTier.Vip : CustomerTier.Standard)}
          />
          Priority / VIP customer
        </label>

        <div class="cf-control-group" style={{ 'justify-content': 'flex-end' }}>
          <button type="button" class="cf-btn" onClick={props.onClose}>
            Cancel
          </button>
          <button type="submit" class="cf-btn cf-btn-primary" disabled={props.submissionPhase === RequestPhase.Busy}>
            {props.submissionPhase === RequestPhase.Busy ? 'Submitting…' : 'Create Order'}
          </button>
        </div>
      </form>
    </div>
  );
}
