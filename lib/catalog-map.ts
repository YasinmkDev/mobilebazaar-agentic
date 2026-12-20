// Pure mapping from Supabase rows to Phone objects.
// Shared by the server catalogue (lib/catalog.ts) and the browser
// catalogue (lib/catalog-client.ts) so both show identical data.
import type { Phone, Variant } from "./types";

export interface PhoneRow {
  id: string; slug: string; brand: string; model: string; tagline: string;
  rating: number | string; review_count: number; colours: string[]; hue: number;
  tags: string[]; pta_approved: boolean; warranty: string;
  specs: Phone["specs"]; is_active: boolean;
}
export interface VariantRow {
  sku: string; phone_id: string; storage_gb: number; ram_gb: number;
  price_pkr: number; old_price_pkr: number | null; stock: number;
}

export function mapCatalogueRows(phoneRows: PhoneRow[], variantRows: VariantRow[]): Phone[] {
  const byPhone = new Map<string, Variant[]>();
  for (const v of variantRows) {
    const list = byPhone.get(v.phone_id) ?? [];
    list.push({
      sku: v.sku,
      storageGb: v.storage_gb,
      ramGb: v.ram_gb,
      pricePkr: v.price_pkr,
      oldPricePkr: v.old_price_pkr ?? undefined,
      stock: v.stock,
    });
    byPhone.set(v.phone_id, list);
  }
  return phoneRows
    .filter((p) => p.is_active)
    .map((p) => ({
      id: p.id,
      slug: p.slug,
      brand: p.brand,
      model: p.model,
      tagline: p.tagline,
      rating: Number(p.rating),
      reviewCount: p.review_count,
      colours: p.colours,
      hue: p.hue,
      tags: p.tags,
      ptaApproved: p.pta_approved,
      warranty: p.warranty,
      specs: p.specs,
      variants: (byPhone.get(p.id) ?? []).sort((a, b) => a.storageGb - b.storageGb),
    }))
    .filter((p) => p.variants.length > 0);
}
