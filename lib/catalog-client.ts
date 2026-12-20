// Browser catalogue for the agent bridge.
// Same source as the storefront: live Supabase tables, seed fallback.
// The anon/publishable key is public by design — safety comes from
// Supabase row-level security, and these reads are read-only.
import type { Phone } from "./types";
import { PHONES } from "./products";
import { mapCatalogueRows, type PhoneRow, type VariantRow } from "./catalog-map";

const URL_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

let cached: Promise<Phone[]> | null = null;

async function fetchTable<T>(table: string): Promise<T[] | null> {
  if (!URL_BASE || !KEY) return null;
  try {
    const res = await fetch(`${URL_BASE}/rest/v1/${table}?select=*`, {
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as T[];
    return Array.isArray(rows) && rows.length > 0 ? rows : null;
  } catch {
    return null;
  }
}

/** Catalogue for agent reads. Cached per page load; seed fallback. */
export function getCatalogueClient(): Promise<Phone[]> {
  if (!cached) {
    cached = (async () => {
      const [phoneRows, variantRows] = await Promise.all([
        fetchTable<PhoneRow>("phones"),
        fetchTable<VariantRow>("variants"),
      ]);
      if (!phoneRows || !variantRows) return PHONES;
      const phones = mapCatalogueRows(phoneRows, variantRows);
      return phones.length > 0 ? phones : PHONES;
    })();
  }
  return cached;
}
