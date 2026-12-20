// Public read-only catalogue for agent sites.
// The bridge frame (public/bridge/bridge-actions.js) has no page and no
// React, so it reads the catalogue from here: same live Supabase data
// (seed fallback) the storefront shows. Nothing visitor-specific.
import { NextResponse } from "next/server";
import { getCatalogue } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export async function GET() {
  const phones = await getCatalogue();
  return NextResponse.json(
    { phones },
    { headers: { "Cache-Control": "public, max-age=60" } },
  );
}
