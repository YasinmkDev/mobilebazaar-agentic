// Registers MobileBazaar's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the
// names in "actions.agentTools" become model tools, called website_<name>.
//
// Every action wraps window.MobileBazaarPage (components/AgentBridge.tsx),
// which calls the same functions as the page's own buttons and forms.
// Business rules live there, never duplicated here. Operations refuse by
// returning {ok: false, reason, field} before changing anything; a throw
// means "unknown outcome" to the agent, so nothing here throws on bad input.
import { SLUGS, SKUS, BRANDS, TAGS } from "./catalogue-index.js";

/** Wait briefly for the React bridge if the runtime booted first. */
async function page() {
  if (window.MobileBazaarPage) return window.MobileBazaarPage;
  await new Promise((resolve) => {
    const done = () => resolve();
    window.addEventListener("mobilebazaar:bridge-ready", done, { once: true });
    setTimeout(done, 3000);
  });
  if (!window.MobileBazaarPage)
    return null;
  return window.MobileBazaarPage;
}

const notReady = () => ({
  ok: false,
  reason: "The store is still loading. Ask the visitor to wait a moment and try again.",
});

async function call(method, args) {
  const p = await page();
  if (!p) return notReady();
  return p[method](args);
}

const str = (description, extra = {}) => ({ type: "string", description, ...extra });

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.getStoreState());
    actions.register(SiteActions.searchPhones());
    actions.register(SiteActions.getPhone());
    actions.register(SiteActions.comparePhones());
    actions.register(SiteActions.addToCart());
    actions.register(SiteActions.setCart());
    actions.register(SiteActions.placeOrder());
    actions.register(SiteActions.trackOrder());
  }

  static getStoreState() {
    return {
      name: "get_store_state",
      description:
        "Store facts (brands, price range, delivery, payment, returns) and the visitor's cart with its version. Call before answering about the store or cart, again in each turn that needs it: results are not kept between turns.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => call("getState"),
    };
  }

  static searchPhones() {
    return {
      name: "search_phones",
      description:
        "Search the live catalogue by brand, budget, RAM, storage, tag or PTA status. Compact summaries (cheapest variant, price, EMI/month, stock), cheapest first, at most 8. Call for recommendations or a price range. Prices are PKR.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          brand: str("Brand name, only if the visitor named one.", { enum: BRANDS }),
          maxPricePkr: {
            type: "integer", minimum: 5000, maximum: 2000000,
            description: "Budget ceiling in PKR, from the visitor. A phone matches if any variant costs this or less.",
          },
          minRamGb: { type: "integer", minimum: 2, maximum: 24, description: "Minimum RAM in GB, if asked." },
          minStorageGb: { type: "integer", minimum: 32, maximum: 1024, description: "Minimum storage in GB, if asked." },
          tag: str("Use case tag, if the visitor named one.", { enum: TAGS }),
          ptaOnly: { type: "boolean", description: "True only if the visitor asked for PTA-approved phones." },
        },
      },
      execute: (args) => call("searchPhones", args),
    };
  }

  static getPhone() {
    return {
      name: "get_phone",
      description:
        "Full details for one phone: specs, colours, warranty, every variant with price, EMI per month and stock. Call before quoting specs or variant prices for a specific phone. Slug comes from website_search_phones results.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["slug"],
        properties: {
          slug: str("Phone slug from search results.", { enum: SLUGS }),
        },
      },
      execute: (args) => call("getPhone", args),
    };
  }

  static comparePhones() {
    return {
      name: "compare_phones",
      description:
        "Side-by-side details for 2 or 3 phones the visitor is choosing between. Slugs come from website_search_phones results. Present the differences that matter (price, camera, battery, display, charging), not every field.",
      effect: "read",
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
      execute: (args) => call("comparePhones", args),
    };
  }

  static addToCart() {
    return {
      name: "add_to_cart",
      description:
        "Add a quantity of one variant to the visitor's visible cart, keeping existing items. Call only when the visitor asks to add or buy. SKU from search or phone results. Returns the updated cart and version, or ok false with a reason. Does not place an order.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["sku", "qty"],
        properties: {
          sku: str("Variant SKU from search or phone details.", { enum: SKUS }),
          qty: { type: "integer", minimum: 1, maximum: 5, description: "How many to add (max 5 per variant)." },
        },
      },
      execute: (args) => call("addToCart", args),
    };
  }

  static setCart() {
    return {
      name: "set_cart",
      description:
        "Set exact quantities for listed cart variants; qty 0 removes the line. Call only when the visitor asks to change or remove items. Validates every line before changing any. Returns the updated cart with its new version.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["items"],
        properties: {
          items: {
            type: "array", minItems: 1, maxItems: 10,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["sku", "qty"],
              properties: {
                sku: { type: "string", enum: SKUS },
                qty: { type: "integer", minimum: 0, maximum: 5 },
              },
            },
            description: "Lines to set, with exact quantities.",
          },
        },
      },
      execute: (args) => call("setCart", args),
    };
  }

  static placeOrder() {
    return {
      name: "place_order",
      description:
        "Place the order for the current cart. First ask the visitor for full name, mobile number, city, complete address and payment method. In the turn you call it, first call website_get_store_state and wait for its result: expectedVersion must be that cart version, and results from earlier turns are not kept. The browser asks the visitor to confirm items and total before anything runs. Cash on Delivery is paid to the rider; online methods are paid on the provider secure page at checkout — never ask for card or wallet details here. Returns the order receipt, or ok false with the site's reason.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["name", "phone", "city", "address", "payment", "expectedVersion"],
        properties: {
          name: str("Visitor's full name.", { minLength: 3, maxLength: 80 }),
          phone: str("Visitor's Pakistani mobile number, e.g. 0345 1234567. The rider calls this.", { minLength: 10, maxLength: 15 }),
          city: str("Delivery city.", { minLength: 2, maxLength: 60 }),
          address: str("Complete address: house, street and area.", { minLength: 10, maxLength: 300 }),
          email: str("Email for the receipt, only if the visitor gave one.", { maxLength: 120 }),
          note: str("Delivery note, only if the visitor gave one.", { maxLength: 200 }),
          payment: str("Payment method the visitor chose.", {
            enum: ["cod", "safepay", "jazzcash", "easypaisa", "payfast", "bank"],
          }),
          expectedVersion: {
            type: "integer", minimum: 0,
            description: "The latest cart version in this turn: from website_get_store_state, or from a cart change made after that read.",
          },
        },
      },
      execute: (args) => call("placeOrder", args),
    };
  }

  static trackOrder() {
    return {
      name: "track_order",
      description:
        "Look up an order's status. Ask the visitor for their order code (like MB-XXXXX) and the mobile number used on the order; both must match. Never guess a code. Returns status and items, or ok false when nothing matches.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["orderId", "phone"],
        properties: {
          orderId: str("Order code the visitor gave, e.g. MB-ABC12.", { minLength: 4, maxLength: 20 }),
          phone: str("Mobile number used on the order.", { minLength: 10, maxLength: 15 }),
        },
      },
      execute: (args) => call("trackOrder", args),
    };
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
