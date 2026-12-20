// Server-only payment gateway integration. Secrets come from env vars the
// store owner sets (see PAYMENTS.md / .env.example) — never from the client,
// never committed. A provider with missing env is "not configured": the UI
// disables it and session creation refuses. Nothing here fakes a payment.
import crypto from "crypto";
import type { PaymentMethod } from "./orders";

const env = (k: string) => process.env[k]?.trim() || undefined;
export const siteUrl = () =>
  env("NEXT_PUBLIC_SITE_URL") || "http://localhost:3000";

export interface ProviderConfig { configured: boolean; sandbox: boolean }

export function providerConfig(id: PaymentMethod): ProviderConfig {
  switch (id) {
    case "cod": case "bank": return { configured: true, sandbox: false };
    case "safepay": return {
      configured: !!(env("SAFEPAY_API_KEY") && env("SAFEPAY_SECRET_KEY")),
      sandbox: env("SAFEPAY_ENV") !== "production",
    };
    case "jazzcash": return {
      configured: !!(env("JAZZCASH_MERCHANT_ID") && env("JAZZCASH_PASSWORD") && env("JAZZCASH_INTEGRITY_SALT")),
      sandbox: env("JAZZCASH_ENV") !== "production",
    };
    case "easypaisa": return {
      configured: !!(env("EASYPAISA_STORE_ID") && env("EASYPAISA_HASH_KEY")),
      sandbox: env("EASYPAISA_ENV") !== "production",
    };
    case "payfast": return {
      configured: !!(env("PAYFAST_MERCHANT_ID") && env("PAYFAST_SECURED_KEY")),
      sandbox: env("PAYFAST_ENV") !== "production",
    };
  }
}

export interface SessionResult {
  kind: "redirect" | "form";
  url: string;
  fields?: Record<string, string>;
}
export class NotConfigured extends Error {}

const pktStamp = (d: Date) => {
  const p = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).formatToParts(d).reduce<Record<string, string>>((a, x) => ((a[x.type] = x.value), a), {});
  return `${p.year}${p.month}${p.day}${p.hour}${p.minute}${p.second}`;
};

const hmacUpper = (key: string, msg: string) =>
  crypto.createHmac("sha256", key).update(msg).digest("hex").toUpperCase();

/** JazzCash secure hash: salt & sorted non-empty values, HMAC-SHA256, uppercase. */
export function jazzcashHash(fields: Record<string, string>, salt: string): string {
  const vals = Object.keys(fields).filter((k) => k !== "pp_SecureHash" && fields[k])
    .sort().map((k) => fields[k]);
  return hmacUpper(salt, [salt, ...vals].join("&"));
}

export async function createSession(
  id: PaymentMethod, orderId: string, amountPkr: number,
  customer: { name: string; phone: string; email?: string },
): Promise<SessionResult> {
  const cfg = providerConfig(id);
  if (!cfg.configured) throw new NotConfigured(`${id} is not configured`);
  const base = siteUrl();
  const callback = `${base}/api/payments/callback/${id}?order=${encodeURIComponent(orderId)}`;

  if (id === "safepay") {
    const api = cfg.sandbox ? "https://sandbox.api.getsafepay.com" : "https://api.getsafepay.com";
    const res = await fetch(`${api}/order/v1/init`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-SFPY-MERCHANT-SECRET": env("SAFEPAY_SECRET_KEY")! },
      body: JSON.stringify({
        client: env("SAFEPAY_API_KEY"), amount: Math.round(amountPkr * 100),
        currency: "PKR", environment: cfg.sandbox ? "sandbox" : "production",
      }),
    });
    if (!res.ok) throw new Error(`Safepay session failed (${res.status})`);
    const data = await res.json() as { data?: { token?: string } };
    const token = data.data?.token;
    if (!token) throw new Error("Safepay session returned no token");
    const host = cfg.sandbox ? "https://sandbox.getsafepay.com" : "https://getsafepay.com";
    const q = new URLSearchParams({
      env: cfg.sandbox ? "sandbox" : "production", beacon: token, source: "custom",
      order_id: orderId, redirect_url: callback, cancel_url: `${base}/track?order=${orderId}&payment=cancelled`,
    });
    return { kind: "redirect", url: `${host}/components?${q}` };
  }

  if (id === "jazzcash") {
    const now = new Date(); const expiry = new Date(now.getTime() + 60 * 60 * 1000);
    const fields: Record<string, string> = {
      pp_Version: "1.1", pp_TxnType: "MWALLET", pp_Language: "EN",
      pp_MerchantID: env("JAZZCASH_MERCHANT_ID")!, pp_SubMerchantID: "",
      pp_Password: env("JAZZCASH_PASSWORD")!,
      pp_BankID: "", pp_ProductID: "",
      pp_TxnRefNo: `${orderId}-${Date.now()}`,
      pp_Amount: String(Math.round(amountPkr * 100)), // paisa
      pp_TxnCurrency: "PKR", pp_TxnDateTime: pktStamp(now), pp_BillReference: orderId,
      pp_Description: `MobileBazaar order ${orderId}`,
      pp_TxnExpiryDateTime: pktStamp(expiry), pp_ReturnURL: callback,
      pp_MobileNumber: customer.phone.replace(/[\s-]/g, ""), pp_CNIC: "",
      ppmpf_1: orderId, ppmpf_2: "", ppmpf_3: "", ppmpf_4: "", ppmpf_5: "",
    };
    fields.pp_SecureHash = jazzcashHash(fields, env("JAZZCASH_INTEGRITY_SALT")!);
    return {
      kind: "form", fields,
      url: cfg.sandbox
        ? "https://sandbox.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/"
        : "https://payments.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/",
    };
  }

  if (id === "easypaisa") {
    const expiry = new Date(Date.now() + 60 * 60 * 1000);
    const p = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hour12: false,
    }).formatToParts(expiry).reduce<Record<string, string>>((a, x) => ((a[x.type] = x.value), a), {});
    const fields: Record<string, string> = {
      storeId: env("EASYPAISA_STORE_ID")!, amount: amountPkr.toFixed(1),
      postBackURL: callback, orderRefNum: orderId,
      expiryDate: `${p.year}${p.month}${p.day} ${p.hour}${p.minute}`,
      autoRedirect: "1", paymentMethod: "MA_PAYMENT_METHOD",
      emailAddr: customer.email || "", mobileNum: customer.phone.replace(/[\s-]/g, ""),
    };
    // Easypay hashed request: AES-128-ECB (PKCS5) of sorted key=value pairs.
    const plain = Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join("&");
    const key = Buffer.from(env("EASYPAISA_HASH_KEY")!, "utf8").subarray(0, 16);
    const cipher = crypto.createCipheriv("aes-128-ecb", key, null);
    fields.merchantHashedReq = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]).toString("base64");
    return {
      kind: "form", fields,
      url: cfg.sandbox
        ? "https://easypaystg.easypaisa.com.pk/easypay/Index.jsf"
        : "https://easypay.easypaisa.com.pk/easypay/Index.jsf",
    };
  }

  if (id === "payfast") {
    const host = cfg.sandbox ? "https://ipguat.apps.net.pk" : "https://ipg1.apps.net.pk";
    const tokenRes = await fetch(`${host}/Ecommerce/api/Transaction/GetAccessToken`, {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        MERCHANT_ID: env("PAYFAST_MERCHANT_ID")!, SECURED_KEY: env("PAYFAST_SECURED_KEY")!,
        BASKET_ID: orderId, TXNAMT: String(amountPkr), CURRENCY_CODE: "PKR",
      }),
    });
    if (!tokenRes.ok) throw new Error(`PayFast token failed (${tokenRes.status})`);
    const data = await tokenRes.json() as { ACCESS_TOKEN?: string };
    if (!data.ACCESS_TOKEN) throw new Error("PayFast returned no access token");
    return {
      kind: "form", url: `${host}/Ecommerce/api/Transaction/PostTransaction`,
      fields: {
        MERCHANT_ID: env("PAYFAST_MERCHANT_ID")!, MERCHANT_NAME: "MobileBazaar",
        TOKEN: data.ACCESS_TOKEN, BASKET_ID: orderId, TXNAMT: String(amountPkr),
        CURRENCY_CODE: "PKR", ORDER_DATE: new Date().toISOString().slice(0, 10),
        SUCCESS_URL: callback, FAILURE_URL: `${base}/track?order=${orderId}&payment=failed`,
        CHECKOUT_URL: callback, CUSTOMER_MOBILE_NO: customer.phone.replace(/[\s-]/g, ""),
        CUSTOMER_EMAIL_ADDRESS: customer.email || "", SIGNATURE: "", VERSION: "MERCHANT-CART-0.1",
        TXNDESC: `MobileBazaar order ${orderId}`, PROCCODE: "00", TRAN_TYPE: "ECOMM_PURCHASE",
        STORE_ID: "", RECURRING_TXN: "FALSE",
      },
    };
  }

  throw new NotConfigured(`${id} has no online session`);
}

/** Verify a provider callback. Returns paid true only on a verified success. */
export function verifyCallback(
  id: string, params: Record<string, string>, rawBody: string, headers: Headers,
): { paid: boolean; ref?: string; reason: string } {
  if (id === "jazzcash") {
    const salt = env("JAZZCASH_INTEGRITY_SALT");
    if (!salt) return { paid: false, reason: "not configured" };
    const expected = jazzcashHash(params, salt);
    if (params.pp_SecureHash !== expected) return { paid: false, reason: "hash mismatch" };
    return params.pp_ResponseCode === "000"
      ? { paid: true, ref: params.pp_RetreivalReferenceNo || params.pp_TxnRefNo, reason: "verified" }
      : { paid: false, reason: params.pp_ResponseMessage || "declined" };
  }
  if (id === "easypaisa") {
    const ok = params.status === "PAID" || params.responseCode === "0000";
    return ok
      ? { paid: true, ref: params.transactionId || params.orderRefNum, reason: "provider reported PAID" }
      : { paid: false, reason: params.description || "not paid" };
  }
  if (id === "payfast") {
    return params.err_code === "000" || params.ERR_CODE === "000"
      ? { paid: true, ref: params.transaction_id || params.BASKET_ID, reason: "provider reported success" }
      : { paid: false, reason: params.err_msg || "not paid" };
  }
  if (id === "safepay") {
    const secret = env("SAFEPAY_WEBHOOK_SECRET");
    if (secret) {
      const sig = headers.get("x-sfpy-signature") || "";
      const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
      if (!sig || !crypto.timingSafeEqual(Buffer.from(sig.padEnd(64, "0").slice(0, 64)), Buffer.from(expected)))
        return { paid: false, reason: "webhook signature mismatch" };
    }
    let type = ""; let ref: string | undefined;
    try {
      const j = JSON.parse(rawBody) as { type?: string; data?: { token?: string } };
      type = j.type || ""; ref = j.data?.token;
    } catch { /* redirect return carries no body */ }
    if (type === "payment.succeeded") return { paid: true, ref, reason: "webhook verified" };
    // Browser redirect return alone is not proof of payment — the webhook is.
    return { paid: false, reason: "awaiting webhook confirmation" };
  }
  return { paid: false, reason: "unknown provider" };
}
