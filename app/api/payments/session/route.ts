import { NextResponse } from "next/server";
import { createSession, NotConfigured } from "@/lib/payments-server";
import type { PaymentMethod } from "@/lib/orders";

export const dynamic = "force-dynamic";

/** Create a hosted-checkout session for an already-placed order. */
export async function POST(req: Request) {
  let body: { method?: PaymentMethod; orderId?: string; amountPkr?: number;
    customer?: { name: string; phone: string; email?: string } };
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, reason: "Bad request" }, { status: 400 }); }
  const { method, orderId, amountPkr, customer } = body;
  if (!method || !orderId || !amountPkr || amountPkr <= 0 || !customer?.phone)
    return NextResponse.json({ ok: false, reason: "Missing order details" }, { status: 400 });
  try {
    const session = await createSession(method, orderId, amountPkr, customer);
    return NextResponse.json({ ok: true, ...session });
  } catch (e) {
    if (e instanceof NotConfigured)
      return NextResponse.json({ ok: false, reason: "This payment method is not set up yet. Choose Cash on Delivery or contact the store." }, { status: 503 });
    return NextResponse.json({ ok: false, reason: "Payment could not be started. Your order is saved — try again or choose Cash on Delivery." }, { status: 502 });
  }
}
