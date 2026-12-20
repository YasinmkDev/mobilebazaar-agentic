import { NextResponse } from "next/server";
import { PAYMENT_METHODS } from "@/lib/payments";
import { providerConfig } from "@/lib/payments-server";

export const dynamic = "force-dynamic";

/** Which payment methods are usable right now (env-configured), sandbox or live. */
export async function GET() {
  const methods = PAYMENT_METHODS.map((m) => ({ id: m.id, ...providerConfig(m.id) }));
  return NextResponse.json({ methods });
}
