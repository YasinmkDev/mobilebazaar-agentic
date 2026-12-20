import { NextResponse } from "next/server";
import { verifyCallback, siteUrl } from "@/lib/payments-server";

export const dynamic = "force-dynamic";

/**
 * Provider return/webhook. Verifies the result server-side, then sends the
 * browser to the tracking page with the verified outcome. Durable payment
 * status lives in Supabase when configured (see PAYMENTS.md); the browser
 * copy is updated from this redirect.
 */
async function handle(provider: string, req: Request) {
  const url = new URL(req.url);
  const order = url.searchParams.get("order") || "";
  const raw = req.method === "POST" ? await req.text() : "";
  const params: Record<string, string> = Object.fromEntries(url.searchParams);
  if (raw && (req.headers.get("content-type") || "").includes("form")) {
    for (const [k, v] of new URLSearchParams(raw)) params[k] = v;
  }
  const result = verifyCallback(provider, params, raw, req.headers);
  // Webhook calls (no browser) get JSON; browser returns get a redirect.
  if ((req.headers.get("content-type") || "").includes("json"))
    return NextResponse.json({ received: true, paid: result.paid });
  const dest = `${siteUrl()}/track?order=${encodeURIComponent(order)}&payment=${result.paid ? "paid" : "pending"}`;
  return NextResponse.redirect(dest, 303);
}

export async function GET(req: Request, ctx: { params: Promise<{ provider: string }> }) {
  return handle((await ctx.params).provider, req);
}
export async function POST(req: Request, ctx: { params: Promise<{ provider: string }> }) {
  return handle((await ctx.params).provider, req);
}
