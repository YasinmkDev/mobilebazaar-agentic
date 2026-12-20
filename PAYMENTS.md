# Payments — setup guide

Checkout offers six methods. Cash on Delivery and Bank transfer work with no
config. The four online gateways activate automatically when their env vars
are set; until then they show **Setup pending** and cannot take money.
Sandbox mode is labelled at checkout. Set `*_ENV=production` only with live
credentials after provider approval.

**Your job:** create the accounts, paste keys into Vercel env vars (or
`.env.local`) yourself — never into chat, never into git. Restart/redeploy
after changing env vars.

## 1. Safepay (recommended — fastest)
1. Sign up at https://sandbox.getsafepay.com (email + password, store name).
2. Dashboard → Developers → API keys: copy **Public API key** → `SAFEPAY_API_KEY`,
   **Secret key** → `SAFEPAY_SECRET_KEY`.
3. Developers → Endpoints → add webhook `https://YOUR-DOMAIN/api/payments/callback/safepay`,
   subscribe to `payment.succeeded`, copy the secret → `SAFEPAY_WEBHOOK_SECRET`.
4. `SAFEPAY_ENV=sandbox`. Test with Safepay's dummy cards from their docs.
   Live: separate production account + KYC, then `SAFEPAY_ENV=production`.

## 2. JazzCash
1. Register on the JazzCash sandbox portal (https://sandbox.jazzcash.com.pk).
2. Copy **Merchant ID**, **Password**, **Integrity Salt** into the three
   `JAZZCASH_*` vars. `JAZZCASH_ENV=sandbox`.
3. Live needs an approved merchant account (CNIC/NTN/business docs).

## 3. EasyPaisa (Easypay)
1. Apply for an online merchant account (easypaisa.com.pk/business) —
   approval typically 7–15 working days; ask explicitly for sandbox keys.
2. **Store ID** → `EASYPAISA_STORE_ID`, **Hash Key** → `EASYPAISA_HASH_KEY`.
   `EASYPAISA_ENV=sandbox`.

## 4. PayFast Pakistan
1. Merchant onboarding with PayFast (APPS); they issue **Merchant ID** +
   **Secured Key** and tell you your live host.
2. `PAYFAST_MERCHANT_ID`, `PAYFAST_SECURED_KEY`, `PAYFAST_ENV=sandbox`
   (sandbox host ipguat; live ipg1 — change in lib/payments-server.ts if
   PayFast assigns ipg2/ipg3).

## How it flows
Order is placed first (status `pending`), server creates a hosted-checkout
session, customer pays on the provider's page, provider returns to
`/api/payments/callback/<provider>` which verifies the signature/hash
server-side before marking the order paid. Card/wallet secrets never touch
this site or the AI assistant.

## Known limits (honest)
- Order records live in browser storage + Supabase mirror; the callback
  updates the customer's browser copy. For durable server-side payment
  status, add a `payment_status` column update in the callback using
  `SUPABASE_SERVICE_ROLE_KEY` once the orders table is authoritative.
- Easypaisa/PayFast callbacks trust the provider's reported status fields;
  re-verify against each provider's current docs during merchant onboarding
  and add their inquiry API before taking live money.
- Paddle/Polar/Stripe/PayPal are intentionally not integrated: Stripe and
  PayPal don't onboard Pakistan businesses, and Paddle/Polar are
  digital-goods-only (physical phones prohibited).
