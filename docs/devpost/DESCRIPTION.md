# MobileBazaar — an agentic phone store for Pakistan

## What it is

MobileBazaar is a working mobile-phone store for the Pakistan market —
PTA-approved phones, PKR pricing, Cash on Delivery — rebuilt as an
**open agentic website**. A visitor talks to one assistant that searches
the live catalogue, compares phones, fills the real cart, places a real
order (after a browser confirmation dialog), and tracks it. Other agent
websites can call MobileBazaar's assistant too: catalogue search, details
and comparison are shared with the whole web, while cart, ordering and
tracking stay private to the visitor on this site.

Try it: "Which phone is best under Rs 70,000 for gaming?" →
"Add the Infinix Hot 60 Pro 256GB to my cart" → order with Cash on
Delivery. Or ask "Can you repair my cracked screen?" and watch it
honestly decline.

## How it conforms

- Publishes `mobilebazaar_assistant.network.json` (generated from HOCON
  source with the spec's build script), `agent-manifest.json`,
  `links.json`, discovery files under `.well-known/`, and the spec
  browser runtime unmodified.
- One front agent, 8 website tools. SKU / slug / brand / tag arguments
  are **schema enums generated from the catalogue** — the model cannot
  invent a phone. Prices and stock are read live (Supabase, seed
  fallback), never baked into instructions.
- Effects are honest: reads and cart writes run immediately and visibly;
  `place_order` is irreversible and opens a confirmation dialog showing
  items, total, name, address and payment — built from the site's own
  read-only check, so a refused order never shows a dialog.
- Cart version counter: an order must name the cart version it read, so
  nobody confirms one cart and pays for another.
- Order tracking requires order code + mobile number to match, with one
  generic refusal that never reveals whether a code exists.
- Cross-site: bridge shares catalogue reads with `callerOrigins: ["*"]`;
  verified with the spec's `check_partner` — "can be called from other
  sites." CORS `*` only on the six public agent files; sandbox-worker
  CSP locked down; nothing blocks framing the bridge.
- BYOK: visitors bring their own provider key (Otari default router);
  it stays in their browser. Per-call cost is budgeted and tested:
  instructions + tool definitions stay under the spec's 16,000-char
  guidance.

## Built with

Next.js 15 + TypeScript, Supabase (PostgreSQL + RLS), the Open Agentic
Web browser runtime, Vercel. The agent calls the **same functions** as
the page's own buttons and checkout form — one source of truth for
validation, pricing and order creation.

## Tested

21 automated tests (adapted from the spec template): network validity
and grounding rules, tool/manifest match, confirmation and decline
paths, refused calls opening no dialog, partner-action isolation,
bundled-form refusal, consent-card focus, bridge reads hand-checked
against the real catalogue, catalogue-index drift, sample-query match,
and the per-call character budget. Full order flow also verified in a
real browser.

## What we learned

Read-after-write is the agent-era bug: React state lags a render, so an
agent that adds to cart and immediately reads it back sees the old cart.
The bridge computes resulting state synchronously and keeps an
authoritative cart mirror — quantity caps and version checks then hold
even under rapid calls. Optional form fields are another: a form always
sends strings, an agent omits fields — shared validation must treat
optional as optional.

## Links

- Live site: <DEPLOYED_URL>
- Network URL: <DEPLOYED_URL>/mobilebazaar_assistant
- Source: <PUBLIC_REPO_URL>
