// The actions MobileBazaar shares with other agent sites, through its
// action bridge. When another site's assistant calls this network, the
// bridge loads this file in a hidden frame on MobileBazaar's origin,
// which has no page — so reads come from /api/catalogue, the same live
// catalogue the storefront shows.
//
// Shared: catalogue search, phone details, comparison. These return only
// what the public page shows (phones, prices, stock), so callerOrigins
// is ["*"] — any agent site may ask. NOT shared: cart, ordering,
// tracking — those belong to one visitor and stay on this site.
import { SLUGS, BRANDS, TAGS } from "../catalogue-index.js";

const CATALOGUE_URL = new URL("../api/catalogue", import.meta.url).href;
let cached = null;

async function catalogue() {
  if (!cached) {
    cached = (async () => {
      const res = await fetch(CATALOGUE_URL);
      if (!res.ok) throw new Error(`Catalogue answered ${res.status}.`);
      const data = await res.json();
      return data.phones;
    })();
    cached.catch(() => { cached = null; });
  }
  return cached;
}

const pkr = (n) => "Rs " + Math.round(n).toLocaleString("en-PK");
const emi = (price) => pkr(price / 12);
const lowest = (p) => Math.min(...p.variants.map((v) => v.pricePkr));

function summary(p) {
  const cheapest = [...p.variants].sort((a, b) => a.pricePkr - b.pricePkr)[0];
  return {
    slug: p.slug,
    name: `${p.brand} ${p.model}`,
    tagline: p.tagline,
    rating: p.rating,
    reviewCount: p.reviewCount,
    tags: p.tags,
    ptaApproved: p.ptaApproved,
    fromPrice: pkr(cheapest.pricePkr),
    fromPricePkr: cheapest.pricePkr,
    emiPerMonth: emi(cheapest.pricePkr),
    cheapestVariant: {
      sku: cheapest.sku,
      storageGb: cheapest.storageGb,
      ramGb: cheapest.ramGb,
      price: pkr(cheapest.pricePkr),
      stock: cheapest.stock,
    },
    variantCount: p.variants.length,
    orderAt: "Order on the MobileBazaar website — Cash on Delivery across Pakistan.",
  };
}

function detail(p) {
  return {
    ...summary(p),
    colours: p.colours,
    warranty: p.warranty,
    specs: p.specs,
    variants: p.variants.map((v) => ({
      sku: v.sku,
      storageGb: v.storageGb,
      ramGb: v.ramGb,
      price: pkr(v.pricePkr),
      pricePkr: v.pricePkr,
      oldPrice: v.oldPricePkr ? pkr(v.oldPricePkr) : null,
      emiPerMonth: emi(v.pricePkr),
      stock: v.stock,
      inStock: v.stock > 0,
    })),
  };
}

const refuse = (reason, field) => ({ ok: false, reason, field });
const str = (description, extra = {}) => ({ type: "string", description, ...extra });

class BridgeActions {
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register(BridgeActions.searchPhones());
    actions.register(BridgeActions.getPhone());
    actions.register(BridgeActions.comparePhones());
  }

  static searchPhones() {
    return {
      name: "search_phones",
      description:
        "Search MobileBazaar's live phone catalogue by brand, budget, RAM, storage, tag or PTA status. Returns compact summaries (cheapest variant, price, EMI per month, stock), cheapest first, at most 8. Prices are PKR as shown on the site. Ordering happens on the MobileBazaar website.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          brand: str("Brand name, only if the visitor named one.", { enum: BRANDS }),
          maxPricePkr: {
            type: "integer", minimum: 5000, maximum: 2000000,
            description: "Budget ceiling in PKR. A phone matches if any variant costs this or less.",
          },
          minRamGb: { type: "integer", minimum: 2, maximum: 24, description: "Minimum RAM in GB, if asked." },
          minStorageGb: { type: "integer", minimum: 32, maximum: 1024, description: "Minimum storage in GB, if asked." },
          tag: str("Use case tag, if the visitor named one.", { enum: TAGS }),
          ptaOnly: { type: "boolean", description: "True only if the visitor asked for PTA-approved phones." },
        },
      },
      execute: async (args) => {
        const phones = await catalogue();
        const matches = phones.filter((p) => {
          if (args.brand && p.brand.toLowerCase() !== args.brand.toLowerCase()) return false;
          if (args.tag && !p.tags.includes(args.tag.toLowerCase())) return false;
          if (args.ptaOnly && !p.ptaApproved) return false;
          return p.variants.some((v) =>
            (args.maxPricePkr === undefined || v.pricePkr <= args.maxPricePkr) &&
            (args.minRamGb === undefined || v.ramGb >= args.minRamGb) &&
            (args.minStorageGb === undefined || v.storageGb >= args.minStorageGb));
        });
        const sorted = matches.sort((a, b) => lowest(a) - lowest(b));
        return {
          matchCount: sorted.length,
          showing: Math.min(sorted.length, 8),
          phones: sorted.slice(0, 8).map(summary),
        };
      },
    };
  }

  static getPhone() {
    return {
      name: "get_phone",
      description:
        "Full details for one MobileBazaar phone: specs, colours, warranty, every variant with price, EMI per month and stock. Slug comes from website_search_phones results. Ordering happens on the MobileBazaar website.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["slug"],
        properties: {
          slug: str("Phone slug from search results.", { enum: SLUGS }),
        },
      },
      execute: async (args) => {
        const phones = await catalogue();
        const phone = phones.find((p) => p.slug === args.slug);
        if (!phone) return refuse(`No phone with slug "${args.slug}" in the catalogue.`, "slug");
        return detail(phone);
      },
    };
  }

  static comparePhones() {
    return {
      name: "compare_phones",
      description:
        "Side-by-side details for 2 or 3 MobileBazaar phones. Slugs come from website_search_phones results. Ordering happens on the MobileBazaar website.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["slugs"],
        properties: {
          slugs: {
            type: "array", minItems: 2, maxItems: 3,
            items: { type: "string", enum: SLUGS },
            description: "2 or 3 phone slugs to compare.",
          },
        },
      },
      execute: async (args) => {
        const phones = await catalogue();
        const picked = args.slugs.map((s) => phones.find((p) => p.slug === s));
        const missing = args.slugs.filter((_, i) => !picked[i]);
        if (missing.length > 0)
          return refuse(`Not in the catalogue: ${missing.join(", ")}.`, "slugs");
        return { phones: picked.map(detail) };
      },
    };
  }
}

export const registerActions = BridgeActions.registerActions;
