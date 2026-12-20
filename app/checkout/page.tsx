"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCart, deliveryFor } from "@/lib/cart";
import { formatPkr } from "@/lib/format";
import { type PaymentMethod } from "@/lib/orders";
import { paymentMeta } from "@/lib/payments";
import PaymentSelector, { type MethodStates } from "@/components/PaymentSelector";
import { validateCheckout, placeOrder } from "@/lib/checkout";

interface Errors { [k: string]: string }

export default function CheckoutPage() {
  const { items, subtotal, clear } = useCart();
  const router = useRouter();
  const delivery = deliveryFor(subtotal);
  const [payment, setPayment] = useState<PaymentMethod>("cod");
  const [methodStates, setMethodStates] = useState<MethodStates>({});
  const [payError, setPayError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch("/api/payments/methods").then((r) => r.json()).then((d) => {
      const map: MethodStates = {};
      for (const m of d.methods ?? []) map[m.id as PaymentMethod] = { configured: m.configured, sandbox: m.sandbox };
      setMethodStates(map);
    }).catch(() => { /* COD + bank still work */ });
  }, []);
  const [errors, setErrors] = useState<Errors>({});
  const [form, setForm] = useState({ name: "", phone: "", city: "", address: "", email: "", note: "" });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  if (items.length === 0) {
    return (
      <div className="wrap section"><div className="empty">
        <h1 style={{ marginTop: 0 }}>Nothing to check out yet</h1>
        <p>Your cart is empty — add a phone first, then come back. We will keep the checkout this simple.</p>
        <Link className="btn btn-primary" href="/shop">Browse phones</Link>
      </div></div>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs = validateCheckout(form);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setPayError(""); setBusy(true);

    const order = placeOrder(items, subtotal, form, payment);
    clear();
    const meta = paymentMeta(payment);
    if (!meta.online) { router.push(`/track?order=${order.id}&new=1`); return; }

    // Online: ask the server for a hosted-checkout session, then hand over.
    try {
      const res = await fetch("/api/payments/session", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method: payment, orderId: order.id, amountPkr: order.total,
          customer: { name: form.name, phone: form.phone, email: form.email || undefined } }),
      });
      const data = await res.json();
      if (!data.ok) { setBusy(false); setPayError(data.reason); router.push(`/track?order=${order.id}&new=1&payment=pending`); return; }
      if (data.kind === "redirect") { window.location.href = data.url; return; }
      const f = document.createElement("form");
      f.method = "POST"; f.action = data.url;
      for (const [k, v] of Object.entries(data.fields as Record<string, string>)) {
        const input = document.createElement("input");
        input.type = "hidden"; input.name = k; input.value = v; f.appendChild(input);
      }
      document.body.appendChild(f); f.submit();
    } catch {
      setBusy(false);
      router.push(`/track?order=${order.id}&new=1&payment=pending`);
    }
  };

  return (
    <div className="wrap section">
      <h1>Checkout</h1>
      <p className="sub">Guest checkout · 6 short fields · all costs already included. No account, no surprise fees.</p>
      <form className="cart-layout" onSubmit={submit} noValidate>
        <div className="form-card">
          <h2>Where do we deliver?</h2>
          <label>Full name
            <input value={form.name} onChange={set("name")} autoComplete="name" aria-invalid={!!errors.name} />
            {errors.name && <span className="field-error">{errors.name}</span>}
          </label>
          <label>Mobile number (rider will call this)
            <input value={form.phone} onChange={set("phone")} inputMode="tel" autoComplete="tel" placeholder="0345 1234567" aria-invalid={!!errors.phone} />
            {errors.phone && <span className="field-error">{errors.phone}</span>}
          </label>
          <label>City
            <input value={form.city} onChange={set("city")} autoComplete="address-level2" aria-invalid={!!errors.city} />
            {errors.city && <span className="field-error">{errors.city}</span>}
          </label>
          <label>Complete address
            <textarea value={form.address} onChange={set("address")} rows={3} autoComplete="street-address" aria-invalid={!!errors.address} />
            {errors.address && <span className="field-error">{errors.address}</span>}
          </label>
          <label>Email (optional, for your receipt)
            <input value={form.email} onChange={set("email")} type="email" autoComplete="email" aria-invalid={!!errors.email} />
            {errors.email && <span className="field-error">{errors.email}</span>}
          </label>
          <label>Delivery note (optional)
            <input value={form.note} onChange={set("note")} placeholder="e.g. Call on arrival" />
          </label>

          <h2 style={{ marginTop: 26 }}>How will you pay?</h2>
          <PaymentSelector value={payment} states={methodStates} onChange={setPayment} />
          {payError && <p className="field-error" role="alert">{payError}</p>}
        </div>

        <aside className="summary-card" aria-label="Order summary">
          <h2>Your order</h2>
          <ul className="summary-items">
            {items.map(({ phone, variant, qty }) => (
              <li key={variant.sku}><span>{phone.brand} {phone.model} · {variant.storageGb}GB × {qty}</span><span className="price">{formatPkr(variant.pricePkr * qty)}</span></li>
            ))}
          </ul>
          <dl>
            <div><dt>Subtotal</dt><dd className="price">{formatPkr(subtotal)}</dd></div>
            <div><dt>Delivery</dt><dd className="price">{delivery === 0 ? "FREE" : formatPkr(delivery)}</dd></div>
            <div className="total-row"><dt>{payment === "cod" ? "Pay on delivery" : "Total"}</dt><dd className="price">{formatPkr(subtotal + delivery)}</dd></div>
          </dl>
          <button type="submit" className="btn btn-primary" style={{ width: "100%" }} disabled={busy}>
            {busy ? "Placing order…" : `${paymentMeta(payment).cta} · ${formatPkr(subtotal + delivery)}`}
          </button>
          <p className="hint">By placing this order you agree to our 7-day return policy. PTA status of every phone is verifiable via SMS 8484.</p>
        </aside>
      </form>
    </div>
  );
}
