// Shared checkout rules — ONE source of truth.
// The checkout form (app/checkout/page.tsx) and the agent bridge
// (components/AgentBridge.tsx) both call these functions, so a visitor
// gets identical validation whether they type the form or ask the assistant.
import { deliveryFor, type ResolvedItem } from "./cart";
import { saveOrder, newOrderId, type Order, type PaymentMethod } from "./orders";
import { recordOrderInSupabase } from "./orders-sync";

export interface CheckoutForm {
  name: string;
  phone: string;
  city: string;
  address: string;
  email?: string;
  note?: string;
}

export type CheckoutErrors = Partial<Record<keyof CheckoutForm, string>>;

/** Validate the delivery form. Returns {} when valid. Never throws. */
export function validateCheckout(form: CheckoutForm): CheckoutErrors {
  const errs: CheckoutErrors = {};
  if (form.name.trim().length < 3) errs.name = "Please enter your full name.";
  if (!/^0?3\d{9}$/.test(form.phone.replace(/[\s-]/g, "")))
    errs.phone = "Enter a valid mobile number, e.g. 0345 1234567.";
  if (form.city.trim().length < 2) errs.city = "Which city should we deliver to?";
  if (form.address.trim().length < 10)
    errs.address = "Add a complete address — house, street and area — so the rider finds you first try.";
  if (form.email && !/^\S+@\S+\.\S+$/.test(form.email))
    errs.email = "That email looks incomplete (email is optional).";
  return errs;
}

export type PlaceOrderCheck =
  | { ok: true }
  | { ok: false; reason: string; field?: string };

/**
 * Read-only check: would placing this order succeed right now?
 * The agent's confirmation dialog calls this first — when it refuses,
 * no dialog opens and the agent gets the site's own reason.
 */
export function checkPlaceOrder(items: ResolvedItem[], form: CheckoutForm): PlaceOrderCheck {
  if (items.length === 0)
    return { ok: false, reason: "The cart is empty — add a phone before placing an order." };
  const errs = validateCheckout(form);
  const first = (Object.keys(errs) as (keyof CheckoutForm)[])[0];
  if (first) return { ok: false, reason: errs[first] as string, field: first };
  return { ok: true };
}

/**
 * Place the order: build it, save it locally, mirror it to Supabase.
 * Caller clears the cart and navigates (form) or reports the receipt (agent).
 * Assumes checkPlaceOrder passed.
 */
export function placeOrder(
  items: ResolvedItem[],
  subtotal: number,
  form: CheckoutForm,
  payment: PaymentMethod,
): Order {
  const delivery = deliveryFor(subtotal);
  const order: Order = {
    id: newOrderId(),
    placedAt: new Date().toISOString(),
    customer: {
      name: form.name.trim(),
      phone: form.phone.trim(),
      city: form.city.trim(),
      address: form.address.trim(),
      email: form.email?.trim() || undefined,
      note: form.note?.trim() || undefined,
    },
    payment,
    paymentStatus: payment === "cod" ? "cod" : "pending",
    items: items.map(({ phone, variant, qty }) => ({
      sku: variant.sku,
      name: `${phone.brand} ${phone.model}`,
      variantLabel: `${variant.storageGb}GB · ${variant.ramGb}GB RAM`,
      pricePkr: variant.pricePkr,
      qty,
    })),
    subtotal,
    delivery,
    total: subtotal + delivery,
    statusIndex: 0,
  };
  saveOrder(order);
  void recordOrderInSupabase(order); // mirror to the Supabase business record
  return order;
}
