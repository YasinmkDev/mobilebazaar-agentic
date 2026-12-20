// Server-side catalogue — Sprint 4 data-layer swap.
// The storefront (Home / Shop / product pages) now reads the LIVE Supabase
// catalogue (phones + variants tables the owner created and seeded).
// If Supabase is unreachable or returns nothing, it falls back to the
// bundled seed in lib/products.ts so the store never renders empty —
// the fallback is logged on the server so the source is always known.
import type { Phone } from "./types";
import { PHONES } from "./products";
import { mapCatalogueRows, type PhoneRow, type VariantRow } from "./catalog-map";

const URL_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

async function fetchTable<T>(table: string): Promise<T[] | null> {
  if (!URL_BASE || !KEY) return null;
  try {
    const res = await fetch(`${URL_BASE}/rest/v1/${table}?select=*`, {
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
      next: { revalidate: 300 },
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as T[];
    return Array.isArray(rows) && rows.length > 0 ? rows : null;
  } catch {
    return null;
  }
}

export async function getCatalogue(): Promise<Phone[]> {
  const [phoneRows, variantRows] = await Promise.all([
    fetchTable<PhoneRow>("phones"),
    fetchTable<VariantRow>("variants"),
  ]);
  if (!phoneRows || !variantRows) {
    console.info("[catalogue] source=local-fallback (Supabase unavailable or empty)");
    return PHONES;
  }
  const phones = mapCatalogueRows(phoneRows, variantRows);
  console.info(`[catalogue] source=supabase phones=${phones.length} variants=${variantRows.length}`);
  return phones.length > 0 ? phones : PHONES;
}

export async function getPhoneBySlug(slug: string): Promise<Phone | undefined> {
  const all = await getCatalogue();
  return all.find((p) => p.slug === slug);
}

export function brandsOf(phones: Phone[]): string[] {
  return [...new Set(phones.map((p) => p.brand))].sort();
}
