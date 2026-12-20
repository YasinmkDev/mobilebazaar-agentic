"use client";
// Premium payment-method selection, built from checkout research:
// - grouped logically (pay on arrival / pay online), most-used first and
//   preselected (COD in Pakistan), radio accordion — never a dropdown
// - each option expands to explain exactly what happens next
// - unconfigured gateways are visible but disabled ("Setup pending"),
//   never a fake checkout; sandbox is labelled honestly
// - trust line: hosted pages only, card details never touch this site
import { PAYMENT_METHODS, type PaymentMeta } from "@/lib/payments";
import type { PaymentMethod } from "@/lib/orders";

export interface MethodState { configured: boolean; sandbox: boolean }
export type MethodStates = Partial<Record<PaymentMethod, MethodState>>;

function Option({ meta, selected, state, onSelect }: {
  meta: PaymentMeta; selected: boolean; state?: MethodState;
  onSelect: (id: PaymentMethod) => void;
}) {
  const configured = state?.configured ?? !meta.online;
  const disabled = !configured;
  return (
    <label className={"pay-card" + (selected ? " selected" : "") + (disabled ? " disabled" : "")}>
      <input type="radio" name="payment" value={meta.id} checked={selected}
        disabled={disabled} onChange={() => onSelect(meta.id)}
        aria-label={meta.name + (disabled ? " (setup pending)" : "")} />
      <span className="pay-mark" style={{ background: meta.markBg, color: meta.markFg }} aria-hidden="true">{meta.mark}</span>
      <span className="pay-main">
        <span className="pay-title">
          <strong>{meta.name}</strong>
          {meta.badge && !disabled && <span className="pay-badge">{meta.badge}</span>}
          {disabled && <span className="pay-badge muted-badge">Setup pending</span>}
          {!disabled && meta.online && state?.sandbox && <span className="pay-badge sandbox-badge">Sandbox</span>}
        </span>
        <small>{meta.tagline}</small>
        {selected && !disabled && <span className="pay-how">{meta.how}</span>}
      </span>
      <span className="pay-radio" aria-hidden="true" />
    </label>
  );
}

export default function PaymentSelector({ value, states, onChange }: {
  value: PaymentMethod; states: MethodStates; onChange: (id: PaymentMethod) => void;
}) {
  const arrival = PAYMENT_METHODS.filter((m) => m.group === "arrival");
  const online = PAYMENT_METHODS.filter((m) => m.group === "online");
  return (
    <div className="pay-selector">
      <p className="pay-group-label">Pay when it arrives</p>
      <div className="pay-options" role="radiogroup" aria-label="Payment method">
        {arrival.map((m) => (
          <Option key={m.id} meta={m} selected={value === m.id} state={states[m.id]} onSelect={onChange} />
        ))}
      </div>
      <p className="pay-group-label">Pay online now</p>
      <div className="pay-options" role="radiogroup" aria-label="Online payment method">
        {online.map((m) => (
          <Option key={m.id} meta={m} selected={value === m.id} state={states[m.id]} onSelect={onChange} />
        ))}
      </div>
      <p className="pay-trust">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="4" y="10" width="16" height="10" rx="2" stroke="currentColor" strokeWidth="2" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="2" />
        </svg>
        Online payments happen on the provider&apos;s secure page. MobileBazaar never sees or stores your card or wallet PIN.
      </p>
    </div>
  );
}
