// Payment method catalogue — client-safe metadata only (no secrets).
// Which methods are actually usable is decided server-side from env config
// (lib/payments-server.ts) and reported by /api/payments/methods.
// A method without config is shown disabled as "Setup pending" — the site
// never pretends an unconfigured gateway can take money.
import type { PaymentMethod } from "./orders";

export interface PaymentMeta {
  id: PaymentMethod;
  name: string;
  tagline: string;
  how: string;
  group: "arrival" | "online";
  badge?: string;
  mark: string; // short brand mark text (no copied logos)
  markBg: string;
  markFg: string;
  cta: string; // primary button label when selected (Baymard: update CTA)
  online: boolean;
}

export const PAYMENT_METHODS: PaymentMeta[] = [
  {
    id: "cod", name: "Cash on Delivery", group: "arrival", online: false,
    tagline: "Pay the rider when your phone arrives",
    how: "No advance payment. Inspect the sealed box, then pay cash to the rider. Our most chosen method across Pakistan.",
    badge: "Most popular", mark: "COD", markBg: "#0A0A0A", markFg: "#FFFFFF",
    cta: "Place order — pay on delivery",
  },
  {
    id: "safepay", name: "Safepay", group: "online", online: true,
    tagline: "Card, Raast, Easypaisa or JazzCash — one secure page",
    how: "You are redirected to Safepay's hosted checkout to pay by debit/credit card (local or international), Raast or wallet. Card details never touch MobileBazaar.",
    badge: "Recommended", mark: "SP", markBg: "#0B6BDE", markFg: "#FFFFFF",
    cta: "Place order & pay with Safepay",
  },
  {
    id: "jazzcash", name: "JazzCash", group: "online", online: true,
    tagline: "JazzCash wallet, card or voucher",
    how: "You are redirected to JazzCash's secure page to approve payment from your JazzCash mobile account, card, or an over-the-counter voucher.",
    mark: "JC", markBg: "#8C1D40", markFg: "#FFFFFF",
    cta: "Place order & pay with JazzCash",
  },
  {
    id: "easypaisa", name: "EasyPaisa", group: "online", online: true,
    tagline: "EasyPaisa mobile account",
    how: "You are redirected to EasyPaisa's secure page and confirm with the OTP sent to your EasyPaisa number.",
    mark: "EP", markBg: "#1C7A3D", markFg: "#FFFFFF",
    cta: "Place order & pay with EasyPaisa",
  },
  {
    id: "payfast", name: "PayFast", group: "online", online: true,
    tagline: "Cards, wallets and bank accounts",
    how: "You are redirected to PayFast's hosted checkout to pay by card, Easypaisa, JazzCash or bank account.",
    mark: "PF", markBg: "#5B2EE5", markFg: "#FFFFFF",
    cta: "Place order & pay with PayFast",
  },
  {
    id: "bank", name: "Bank transfer", group: "online", online: false,
    tagline: "Transfer to our bank account",
    how: "We send our bank details after you order. Your order is confirmed once the transfer is verified — usually within a few working hours.",
    mark: "BT", markBg: "#44403C", markFg: "#FFFFFF",
    cta: "Place order — bank details to follow",
  },
];

export const paymentMeta = (id: PaymentMethod): PaymentMeta =>
  PAYMENT_METHODS.find((m) => m.id === id) ?? PAYMENT_METHODS[0];
