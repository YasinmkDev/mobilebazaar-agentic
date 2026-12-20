"use client";
// Agent bridge: publishes the page object the assistant's actions call.
//
// Why this exists: the agent runtime loads plain JS from public/, but the
// store's state (cart) lives in React. This component sits inside
// CartProvider, so it sees the SAME cart the visitor sees, and exposes
// operations on window.MobileBazaarPage for public/site-actions.js.
//
// Rules every operation follows (from the spec):
// - Refuse by RETURNING {ok:false, reason, field?} before changing anything.
//   Throwing means "unknown outcome" to the agent — only for real failures.
// - Never move focus or reset forms: the visitor may be typing in chat.
// - Facts come from the live catalogue, never from constants here.
import { useEffect, useRef } from "react";
import { useCart, deliveryFor, resolveItems, FREE_DELIVERY_THRESHOLD, DELIVERY_FEE, type CartItem, type ResolvedItem } from "@/lib/cart";
import { PHONES } from "@/lib/products";
import { getCatalogueClient } from "@/lib/catalog-client";
import { checkPlaceOrder, placeOrder, type CheckoutForm } from "@/lib/checkout";
import { findOrder, ORDER_STEPS, PAYMENT_LABELS, type PaymentMethod } from "@/lib/orders";
import { formatPkr } from "@/lib/format";
import { lowestPrice, emiMonthly, type Phone } from "@/lib/types";

type Refusal = { ok: false; reason: string; field?: string };
const refuse = (reason: string, field?: string): Refusal => ({ ok: false, reason, field });

const MAX_QTY = 5; // same cap the cart UI enforces

function summary(p: Phone) {
  const cheapest = [...p.variants].sort((a, b) => a.pricePkr - b.pricePkr)[0];
  return {
    slug: p.slug,
    name: `${p.brand} ${p.model}`,
    tagline: p.tagline,
    rating: p.rating,
    reviewCount: p.reviewCount,
    tags: p.tags,
    ptaApproved: p.ptaApproved,
    fromPrice: formatPkr(cheapest.pricePkr),
    fromPricePkr: cheapest.pricePkr,
    emiPerMonth: formatPkr(emiMonthly(cheapest.pricePkr)),
    cheapestVariant: {
      sku: cheapest.sku,
      storageGb: cheapest.storageGb,
      ramGb: cheapest.ramGb,
      price: formatPkr(cheapest.pricePkr),
      stock: cheapest.stock,
    },
    variantCount: p.variants.length,
  };
}

function detail(p: Phone) {
  return {
    ...summary(p),
    colours: p.colours,
    warranty: p.warranty,
    specs: p.specs,
    variants: p.variants.map((v) => ({
      sku: v.sku,
      storageGb: v.storageGb,
      ramGb: v.ramGb,
      price: formatPkr(v.pricePkr),
      pricePkr: v.pricePkr,
      oldPrice: v.oldPricePkr ? formatPkr(v.oldPricePkr) : null,
      emiPerMonth: formatPkr(emiMonthly(v.pricePkr)),
      stock: v.stock,
      inStock: v.stock > 0,
    })),
  };
}

export default function AgentBridge() {
  const cart = useCart();
  const cartRef = useRef(cart);
  cartRef.current = cart;

  // Cart version: increments on every cart change, however it was made
  // (page buttons or agent). place_order requires the current version,
  // so a visitor never confirms one cart and pays for another.
  const versionRef = useRef(0);
  const signature = cart.items.map((i) => `${i.variant.sku}x${i.qty}`).join(",");
  const lastSignature = useRef(signature);
  // Authoritative raw cart mirror, updated synchronously by agent
  // mutations. React state lags a render behind, so validating against
  // it would let rapid calls slip past the quantity cap (Step 5 QA).
  const rawRef = useRef<CartItem[]>([]);
  useEffect(() => {
    if (signature !== lastSignature.current) {
      // Page-side change (buttons, localStorage load): adopt it.
      lastSignature.current = signature;
      versionRef.current += 1;
      rawRef.current = cart.items.map((i) => ({ sku: i.variant.sku, qty: i.qty }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  // Catalogue for resolving cart lines synchronously after a mutation.
  const phonesRef = useRef<Phone[]>(PHONES);
  useEffect(() => {
    void getCatalogueClient().then((p) => { phonesRef.current = p; });
  }, []);

  useEffect(() => {
    const stateFrom = (items: ResolvedItem[]) => {
      const subtotal = items.reduce((s, i) => s + i.qty * i.variant.pricePkr, 0);
      const delivery = deliveryFor(subtotal);
      return {
        items: items.map(({ phone, variant, qty }) => ({
          sku: variant.sku,
          name: `${phone.brand} ${phone.model}`,
          variant: `${variant.storageGb}GB · ${variant.ramGb}GB RAM`,
          qty,
          unitPrice: formatPkr(variant.pricePkr),
          lineTotal: formatPkr(variant.pricePkr * qty),
        })),
        count: items.reduce((s, i) => s + i.qty, 0),
        subtotal: formatPkr(subtotal),
        delivery: delivery === 0 ? "FREE" : formatPkr(delivery),
        total: formatPkr(subtotal + delivery),
        totalPkr: subtotal + delivery,
        version: versionRef.current,
      };
    };
    const cartState = () => stateFrom(resolveItems(rawRef.current, phonesRef.current));

    // After an agent mutation, React has not re-rendered yet, so reading
    // the cart back would return the OLD cart (found in Step 5 QA: total
    // Rs 0 after a successful add). Compute the resulting cart directly,
    // bump the version synchronously, and let the signature effect above
    // see the same signature later without double-counting.
    const commitCart = (nextRaw: CartItem[]) => {
      rawRef.current = nextRaw.map((i) => ({ ...i }));
      const items = resolveItems(nextRaw, phonesRef.current);
      const sig = items.map((i) => `${i.variant.sku}x${i.qty}`).join(",");
      if (sig !== lastSignature.current) {
        lastSignature.current = sig;
        versionRef.current += 1;
      }
      return stateFrom(items);
    };
    const rawNow = (): CartItem[] => rawRef.current.map((i) => ({ ...i }));

    const findVariant = async (sku: string) => {
      const phones = await getCatalogueClient();
      for (const phone of phones) {
        const variant = phone.variants.find((v) => v.sku === sku);
        if (variant) return { phone, variant };
      }
      return null;
    };

    const page = {
      /** Sync cart snapshot for the confirmation dialog's details. */
      cartSnapshot: () => cartState(),

      /** Store facts + cart. The agent calls this before answering. */
      async getState() {
        const phones = await getCatalogueClient();
        const prices = phones.map(lowestPrice);
        const today = new Date();
        return {
          today: today.toISOString().slice(0, 10),
          todayLabel: today.toLocaleDateString("en-GB", {
            weekday: "short", day: "numeric", month: "short", year: "numeric",
          }),
          store: {
            name: "MobileBazaar",
            sells: "PTA-approved mobile phones in Pakistan, official warranty",
            phoneCount: phones.length,
            brands: [...new Set(phones.map((p) => p.brand))].sort(),
            priceRange: `${formatPkr(Math.min(...prices))} – ${formatPkr(Math.max(...prices))}`,
            delivery: `FREE on orders of ${formatPkr(FREE_DELIVERY_THRESHOLD)} or more, otherwise ${formatPkr(DELIVERY_FEE)}`,
            paymentMethods: Object.values(PAYMENT_LABELS),
            paymentNote:
              "Cash on Delivery is paid to the rider. Online methods (Safepay, JazzCash, EasyPaisa, PayFast) are paid on the provider secure page at checkout; bank transfer details are sent by the store. The assistant never takes card or wallet details.",
            returns: "7-day return policy",
            ptaNote: "PTA status of every phone is verifiable via SMS 8484.",
            emiNote: "EMI figures shown are price divided by 12 months, for illustration; the store does not approve EMI plans on this site.",
          },
          cart: cartState(),
        };
      },

      async searchPhones(args: {
        brand?: string; maxPricePkr?: number; minRamGb?: number;
        minStorageGb?: number; tag?: string; ptaOnly?: boolean;
      }) {
        const phones = await getCatalogueClient();
        const matches = phones.filter((p) => {
          if (args.brand && p.brand.toLowerCase() !== args.brand.toLowerCase()) return false;
          if (args.tag && !p.tags.includes(args.tag.toLowerCase())) return false;
          if (args.ptaOnly && !p.ptaApproved) return false;
          return p.variants.some((v) =>
            (args.maxPricePkr === undefined || v.pricePkr <= args.maxPricePkr) &&
            (args.minRamGb === undefined || v.ramGb >= args.minRamGb) &&
            (args.minStorageGb === undefined || v.storageGb >= args.minStorageGb));
        });
        const sorted = matches.sort((a, b) => lowestPrice(a) - lowestPrice(b));
        return {
          matchCount: sorted.length,
          showing: Math.min(sorted.length, 8),
          phones: sorted.slice(0, 8).map(summary),
        };
      },

      async getPhone(args: { slug: string }) {
        const phones = await getCatalogueClient();
        const phone = phones.find((p) => p.slug === args.slug);
        if (!phone) return refuse(`No phone with slug "${args.slug}" in the catalogue.`, "slug");
        return detail(phone);
      },

      async comparePhones(args: { slugs: string[] }) {
        const phones = await getCatalogueClient();
        const picked = args.slugs.map((s) => phones.find((p) => p.slug === s));
        const missing = args.slugs.filter((_, i) => !picked[i]);
        if (missing.length > 0)
          return refuse(`Not in the catalogue: ${missing.join(", ")}.`, "slugs");
        return { phones: (picked as Phone[]).map(detail) };
      },

      async addToCart(args: { sku: string; qty: number }) {
        const found = await findVariant(args.sku);
        if (!found) return refuse(`SKU "${args.sku}" is not in the catalogue.`, "sku");
        if (found.variant.stock <= 0)
          return refuse(`${found.phone.brand} ${found.phone.model} (${args.sku}) is out of stock.`, "sku");
        const inCart = rawRef.current.find((i) => i.sku === args.sku)?.qty ?? 0;
        if (inCart + args.qty > MAX_QTY)
          return refuse(`At most ${MAX_QTY} of one variant per order; the cart already has ${inCart}.`, "qty");
        if (inCart + args.qty > found.variant.stock)
          return refuse(`Only ${found.variant.stock} in stock for ${args.sku}.`, "qty");
        cartRef.current.add(args.sku, args.qty);
        const next = rawNow();
        const line = next.find((i) => i.sku === args.sku);
        if (line) line.qty = Math.min(line.qty + args.qty, MAX_QTY);
        else next.push({ sku: args.sku, qty: args.qty });
        return { ok: true, cart: commitCart(next) };
      },

      async setCart(args: { items: { sku: string; qty: number }[] }) {
        // Validate everything before changing anything.
        for (const line of args.items) {
          const found = await findVariant(line.sku);
          if (!found) return refuse(`SKU "${line.sku}" is not in the catalogue.`, "items");
          if (line.qty > MAX_QTY)
            return refuse(`At most ${MAX_QTY} of one variant per order (${line.sku}).`, "items");
          if (line.qty > found.variant.stock)
            return refuse(`Only ${found.variant.stock} in stock for ${line.sku}.`, "items");
        }
        const next = rawNow();
        for (const line of args.items) {
          const existing = next.find((i) => i.sku === line.sku);
          if (line.qty <= 0) {
            cartRef.current.remove(line.sku);
            const idx = next.findIndex((i) => i.sku === line.sku);
            if (idx >= 0) next.splice(idx, 1);
          } else if (existing) {
            cartRef.current.setQty(line.sku, line.qty);
            existing.qty = line.qty;
          } else {
            cartRef.current.add(line.sku, line.qty);
            next.push({ sku: line.sku, qty: line.qty });
          }
        }
        return { ok: true, cart: commitCart(next) };
      },

      /** Read-only check the confirmation dialog runs before opening. */
      checkPlaceOrder(args: CheckoutForm & { expectedVersion: number }) {
        if (args.expectedVersion !== versionRef.current)
          return refuse("The cart changed since it was read. Read the cart again and confirm the new total.");
        return checkPlaceOrder(resolveItems(rawRef.current, phonesRef.current), args);
      },

      placeOrder(args: CheckoutForm & { payment: PaymentMethod; expectedVersion: number }) {
        const check = page.checkPlaceOrder(args);
        if (!check.ok) return check;
        const items = resolveItems(rawRef.current, phonesRef.current);
        const subtotal = items.reduce((s, i) => s + i.qty * i.variant.pricePkr, 0);
        const order = placeOrder(items, subtotal, args, args.payment);
        cartRef.current.clear();
        commitCart([]); // cart emptied: version moves on
        return {
          ok: true,
          orderId: order.id,
          total: formatPkr(order.total),
          payment: PAYMENT_LABELS[order.payment],
          status: ORDER_STEPS[order.statusIndex],
          nextStep:
            order.payment === "cod"
              ? "Pay the rider when the phone arrives. The rider will call the mobile number given."
              : "The store will send payment details; the order is confirmed once payment is verified.",
          trackHint: `Track it on the Track page with order code ${order.id}.`,
        };
      },

      trackOrder(args: { orderId: string; phone: string }) {
        const order = findOrder(args.orderId);
        const digits = (s: string) => s.replace(/\D/g, "").replace(/^92/, "0");
        // One generic refusal: never reveal whether the code exists.
        if (!order || digits(order.customer.phone) !== digits(args.phone))
          return refuse("No order matches that code and mobile number. Check both and try again.");
        return {
          ok: true,
          orderId: order.id,
          status: ORDER_STEPS[order.statusIndex],
          statusStep: `${order.statusIndex + 1} of ${ORDER_STEPS.length}`,
          items: order.items.map((i) => `${i.name} · ${i.variantLabel} × ${i.qty}`),
          total: formatPkr(order.total),
          payment: PAYMENT_LABELS[order.payment],
          city: order.customer.city,
        };
      },
    };

    (window as unknown as { MobileBazaarPage: typeof page }).MobileBazaarPage = page;
    window.dispatchEvent(new Event("mobilebazaar:bridge-ready"));
    return () => {
      delete (window as unknown as { MobileBazaarPage?: typeof page }).MobileBazaarPage;
    };
  }, []);

  return null;
}
