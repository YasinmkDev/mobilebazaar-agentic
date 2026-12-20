# MobileBazaar → Open Agentic Web Challenge: Research + Build Plan

**Challenge:** Cognizant Open Agentic Web Challenge (Devpost)
**Deadline:** 11 Jan 2027, 21:00 PKT · **Prize pool:** $10,000
**Judging:** Stage 1 = pass/fail spec conformance. Stage 2 = Technological
Implementation, Design, Potential Impact, Quality of Idea (equal weight).
**This document:** what we build, how, when, where — and why each decision
is made, so you learn the system while we build it.

---

## 1. What an "open agentic website" actually is

A normal website plus four public things:

| Piece | File(s) | Job |
|---|---|---|
| Agent network description | `mobilebazaar.network.json` | Declares the agents, their instructions, and the tools they may call. Data, not code. Public — anyone can read it. |
| Manifest | `agent-manifest.json` | Points to the network, names the front agent, brand, theme, LLM router, peer policy, and the site actions. |
| Runtime | `runtime/` (official copy) | JavaScript that runs the agent network **in the visitor's browser**. No agent server. |
| Interface | Assistant section on the page | Chat + ⚙ AI model settings (visitor brings their own LLM key — "BYOK"). |

Plus linking files so **other agent websites can call yours**:
`links.json`, `bridge/action-bridge.html`, `bridge/bridge-actions.js`,
and `.well-known/` discovery files.

Key mental model: **the agent is not a chatbot bolted on.** It calls your
site's own functions as tools (`website_search_phones`, `website_add_to_cart`,
…). The page buttons and the agent call the *same* functions, so there is
one set of business rules. Facts (prices, stock) come only from tool
results — never from the prompt, never invented. That grounding rule is
what Stage 1 conformance and the judges care about.

## 2. The big architecture decision: Next.js vs static

The official skill assumes a **static site** (plain HTML/CSS/JS, one page
script). MobileBazaar is **Next.js 15 + React + Supabase**. Three options:

**A. Static-export the Next.js app** (`output: 'export'`) and agentify the
export. ✗ Dynamic routes, admin, and server catalogue reads all fight the
export; cart state lives in React context, not a plain page object.

**B. Keep Next.js on Vercel; put the agent bundle in `public/`.** ✓
`agent-manifest.json`, the network JSON, `links.json`, `runtime/`,
`site.js`, `site-actions.js`, `bridge/` are static files Next.js serves
as-is. CORS/CSP headers go in `next.config`. The assistant mounts on the
home page through a small client component. Actions reach the real app
through a **bridge**: reads fetch the live Supabase catalogue (public anon
key, read-only), cart/checkout call the same React cart logic the buttons
use, exposed as one page object. The real store keeps working; the agent
acts on the real store. This is the strongest submission for Design +
Impact: a complete product, not a demo shell.

**C. Separate static companion page** that only reads data and links out.
✗ The agent can't touch the real cart or checkout. Weakest product story.

**Decision: B.** One risk to verify early: the manifest declares
`deployment.mode: "static"` — that describes the agent bundle (static
files, browser runtime), which B satisfies. We verify with their validator
and conformance checks before anything else depends on it.

## 3. Agent design: one agent or two?

The spec's own measurements (guesthouse example, qwen3.8-flash):

| Turn | One agent | Front + specialist |
|---|---|---|
| Book (all details in one message) | 21s, 26k tokens | 35s, 30k |
| Cancel | 14s, 14k | 18s, 17k |
| Read-only questions | same | ~10% fewer tokens |

Every delegation = extra model calls = visitor's money + waiting time.
Split only for: separate knowledge, separate system, separate workflow,
or **separate permissions** (irreversible actions isolated).

MobileBazaar's irreversible action is placing a COD order. Two honest
options:
- **One agent** (like their pizza example: menu + cart + order in one).
  Faster, cheaper, simpler. The confirmation dialog still protects checkout.
- **Front + orders specialist.** Shows multi-agent delegation; checkout
  permissions isolated. Costs ~10s + tokens on order turns.

**Recommendation: start with one agent**, measure, split only if order
turns confuse it. Judges reward a network that works reliably over one
that looks complex. (Your call — flag it at Step 0.)

### Proposed tools (each = one site action)

| Tool | Effect | What it does |
|---|---|---|
| `website_get_store_state` | read | Catalogue summary (brands, price range), cart + version, delivery rules (free ≥ Rs 50,000, else Rs 350), today's date |
| `website_search_phones` | read | Filter by brand / budget / RAM / storage / PTA; returns compact summaries |
| `website_get_phone` | read | Full specs, variants, stock, warranty for one phone (SKU from enum — model can't invent products) |
| `website_compare_phones` | read | Side-by-side of 2–3 phones |
| `website_add_to_cart` / `website_set_cart` | write | Change cart; visible + undoable on page |
| `website_place_order` | **irreversible** | COD checkout; confirmation dialog first; cart version check |
| `website_track_order` | read | Status only after order-code + phone match; code kept private via `slyData` (never reaches the model) |

Decline list (agent says plainly): repairs, EMI/installments (unless the
site really offers them), international shipping, price negotiation,
other customers' orders.

Sample queries (must really work as first message): "Best phone under
Rs 60,000 with 8GB RAM?", "Compare Galaxy A55 and Redmi Note 13",
"Add the 256GB variant to my cart", "Track my order" (demo code in
README), one it must decline: "Can you repair my cracked screen?"

## 4. Factors that decide quality

### Performance / efficiency
- **Model calls are the bottleneck**, not our code: 15–35s per turn is
  normal. Fewer agents, fewer tools, shorter instructions = faster + cheaper.
- Instruction budget: ~5,000 chars per agent; system+tools per call
  ≤16,000 chars (their test enforces it). Tool descriptions are sent on
  *every* call — write them tight.
- Tool results live **one turn only**. The order action must re-read cart
  state in the same turn it places the order.
- Return **compact summaries** from search (25 phones × full specs would
  blow the prompt); full detail only via `get_phone`.
- Lazy-load the assistant after the storefront is interactive so it never
  hurts LCP. Public agent files are static → CDN-cached.
- Catalogue reads: Supabase REST with the existing 300s revalidation
  pattern; seed fallback stays so the store never renders empty.

### Security
- **BYOK key lives in the visitor's browser storage. Any script on the
  page can read it.** → HTTPS only, **no third-party scripts**, restrictive
  CSP, sandbox-worker CSP header exactly as spec'd.
- `irreversible` actions open a confirmation dialog showing items + total.
  `write` actions run **without** a dialog (a known gap vs spec §3.1 —
  we disclose it): keep writes reversible and visible.
- **Refuse by returning** `{ok:false, reason}` — never throw (a throw =
  "unknown outcome, do not retry"). Validate everything before changing
  anything.
- **Cart version counter:** visitor confirms cart v7; if the cart changed,
  order refuses. Nobody confirms one cart and pays for another.
- **Enum SKUs** built from the real catalogue: the model physically cannot
  invent a phone or a price.
- **Private values stay from the model** (`slyData`): order codes, phone
  numbers. Other people's orders are never returned; tracking needs
  code + phone match, near-misses refused.
- Supabase anon key is public by design — safety comes from **RLS
  policies**, not secrecy. Verify RLS before launch; agent reads must be
  read-only.
- CORS `*` **only** on the public agent files, never on business
  endpoints. No `X-Frame-Options` on `bridge/` (callers load it in a
  hidden frame). `allowed_peers` closed policy: runtime refuses origins
  we didn't list.
- Prompt injection: product data and partner answers are untrusted text.
  Grounding rules + schema validation + confirmation dialog are the
  three layers. Never put keys/personal data in published files — the
  network file, instructions included, is public.

### Accessibility
- Assistant mounts with header/chat/agents/settings slots; settings
  outside the chat box so messages keep room.
- Operations must **not move focus** or reset forms — the visitor may be
  typing in chat or checkout while the agent acts.
- White text sits on `--ns-primary`: MobileBazaar Signal Red `#D71921`
  must pass contrast (verify ≥4.5:1; darken for the assistant theme if not).
- Keyboard-operable chat, dialog, consent card; visible focus; sample
  queries as tappable starters; page fully usable if the assistant fails
  to boot (progressive enhancement); respect reduced motion; test at
  390px width.

### Correctness / trust
- No `demo_mode`, no invented prices/stock/dates. Amounts formatted as
  the page shows them (Rs, commas). Dates given with weekday (model has
  no clock).
- Receipts only: `succeeded` / `cancelled` / `unknown` — agent reports
  exactly that, never retries an unknown.
- Page-only facts (delivery fee, warranty, PTA) come through read
  actions, never copied into instructions (they'd drift).

### Cross-site (the "open web" part judges look for)
- Other agent sites run our network in *their* visitor's browser and get
  only what `bridge/bridge-actions.js` shares: phone search + details
  (public catalogue → `callerOrigins: ["*"]` is safe and generous).
- Consent card before any partner call; ≤4 partner calls per message.
- Network URL = site folder + network name, e.g.
  `https://<domain>/mobilebazaar_assistant`. Optional: list on NANDA
  Index / agentic websites list (your approval first — it publishes us).

### Cost decision: BYOK vs publisher-funded
- **BYOK (default):** visitor pays with their own key (Otari default).
  Zero cost/risk to you; judges must add a key.
- **Publisher-funded:** you run a small proxy holding your key; visitors
  chat free. Frictionless demo, but anyone can call the public proxy —
  needs spending cap, per-IP limits, model allowlist, max_tokens.
- **Recommendation: BYOK for the submission.** Add funded mode later only
  if you want public traffic. (Your call at Step 0.)

## 5. Build steps — what / how / when / where

Each step ends with something you can see and a 2-minute explanation from
me. Nothing moves to the next step until its check passes.

| # | Step | Where | Check before moving on |
|---|---|---|---|
| 0 | Decisions: runtime-copy approval, one vs two agents, BYOK vs funded, Vercel deploy OK | This chat | You confirm |
| 1 | Inventory MobileBazaar: data, state, operations, not-supported list (file:line for each) | `mobilebazaar-agentic/` | Table reviewed with you |
| 2 | Expose operations: one page bridge so buttons + agent call the same cart/checkout/catalog functions; refusals return `{ok:false}`; cart version counter | `lib/`, `components/` | Store still works by hand; typecheck clean |
| 3 | `public/site-actions.js`: register the 7 tools with schemas, effects, descriptions | `public/` | Each action unit-checked |
| 4 | Network source `mobilebazaar_assistant.hocon` (instructions, grounding, sample queries) → official build script → `.network.json` + manifest + links + discovery files | `public/` | Validator passes, zero errors |
| 5 | Mount assistant on home page: section, theme colors, greeting, order confirmation dialog words | `app/`, `public/site.js` | Page works with assistant broken (kill-switch test) |
| 6 | Bridge shared reads for other agent sites | `public/bridge/` | Partner check script passes |
| 7 | Tests: Node test suite per action (refusals, version mismatch, dialog, privacy scan) + console check without a key + live check with your key (never pasted in chat) | `tests/` | All green |
| 8 | Deploy to Vercel + headers (CORS on public files, sandbox CSP, no frame block on bridge) | Vercel (your account) | Public URLs fetch clean; cross-origin call works |
| 9 | Submission pack: Devpost description, screenshots, 2-min video script (you on camera), public repo | Devpost + YouTube | Submitted before 11 Jan 21:00 PKT |

Timeline: ~22 days to deadline. Steps 1–7 are days of work, not weeks;
the long pole is your video + Devpost registration, so we do those early
in parallel.

## 6. What I need from you

1. **Approve using the official runtime + build scripts** (flagged by my
   security check; it's the challenge's own code, meant to be copied in).
2. One agent or two? (I recommend one.)
3. BYOK or publisher-funded? (I recommend BYOK.)
4. OK to deploy to your Vercel and later push a new **public** GitHub repo
   (open source is a challenge rule)?
5. Register on Devpost + record the video when we reach Step 9.
