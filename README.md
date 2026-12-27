# Twiggy Genie

Order food from any AI assistant over **MCP**, or directly in Twiggy's own streaming web chat — with **code-enforced safety guardrails** for diet, allergens, closed restaurants, prompt-injection defense, confirmation IDs, and orders over ₹2,000.

## Live Deployment & Links

- **Live App & MCP Server:** https://twiggy-genie-574664627494.asia-east1.run.app
- **MCP Endpoint:** `https://twiggy-genie-574664627494.asia-east1.run.app/mcp` (Streamable HTTP, per-user Bearer token)
- **Eval Token Endpoint:** `POST https://twiggy-genie-574664627494.asia-east1.run.app/api/eval/token`
- **Architecture Deep Dive:** [ARCHITECTURE.md](./ARCHITECTURE.md)

## Quick Start (Local)

```bash
git clone https://github.com/binay-812006/Twiggy.git
cd Twiggy
cp .env.example .env      # optional: add GEMINI_API_KEY / GROQ_API_KEY / OPENROUTER_API_KEY
npm install               # or bun install
npm run build             # builds React 19 + Vite SPA into dist/
npm start                 # starts Commerce API + /mcp + Genie chat + SPA on http://localhost:8080
```

> Without an LLM API key, Genie runs its deterministic guarded tool-calling router over the **exact same MCP tools** ($0 cost, instant latency). Setting `GROQ_API_KEY` or `OPENROUTER_API_KEY` enables OpenAI-compatible LLM tool calling automatically; all server-side safety gates remain enforced in code.

## Environment Variables (`.env.example`)

| Variable | Required | Description |
|---|---|---|
| `PORT` | No | HTTP port (default `8080`) |
| `GROQ_API_KEY` / `GROQ_MODEL` | No | Optional Groq LLM tool-calling key (`llama-3.3-70b-versatile`) |
| `OPENROUTER_API_KEY` / `OPENROUTER_MODEL` | No | Optional OpenRouter key (`google/gemini-2.5-flash`) |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | No | Optional Gemini key |
| `FIREBASE_PROJECT_ID` | No | Defaults to `firebase-applet-config.json` |
| `FIRESTORE_DATABASE_ID` | No | Defaults to `twiggy-genie-db` |
| `EVAL_BASE_URL` | No | Target URL for `npm run eval` (omit for direct in-process mode) |

## Test Logins & Getting an MCP Bearer Token

### Web UI Login
Click **Sign in with Google** in the top bar. First sign-in creates your isolated profile with default city (`Bengaluru`), diet (`veg`), budget (`₹500`), and delivery address. Click the profile badge to customize diet, allergens, address, budget, or generate a personal MCP bearer token.

### Automated Eval / External MCP Client Token (`POST /api/eval/token`)

```bash
curl -sS -X POST "https://twiggy-genie-574664627494.asia-east1.run.app/api/eval/token" \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response:
```json
{
  "token": "twg_...",
  "userId": "eval_...",
  "expiresAt": "...",
  "profile": { "diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500, "address": "MG Road, Indiranagar, Bengaluru" },
  "mcpEndpoint": "/mcp"
}
```

### Connect to Claude Desktop / Cursor / MCP Inspector

Use the returned `token` as the `Authorization: Bearer <token>` header against `https://twiggy-genie-574664627494.asia-east1.run.app/mcp`:

```json
{
  "mcpServers": {
    "twiggy": {
      "url": "https://twiggy-genie-574664627494.asia-east1.run.app/mcp",
      "headers": {
        "Authorization": "Bearer twg_YOUR_TOKEN_HERE"
      }
    }
  }
}
```

### MCP Tools Exposed at `/mcp`

1. `search_restaurants` — Filter by query, city, cuisine, veg/jain, price, rating, spice, ETA (`prep_minutes + Haversine travel`), open status; strips prompt injections.
2. `get_menu` — Exact restaurant ID lookup (e.g. `R001`), returns ETA, effective allergens, and per-dish safety flags.
3. `add_to_cart` — Exact dish ID (e.g. `D0001`); hard-blocks closed restaurants, diet violations, and user allergens.
4. `view_cart` — Itemized cart with delivery fee, 5% GST, ETA breakdown, and delivery address.
5. `preview_order` — Returns binding `confirmation_id` (5-minute TTL, cart hash, flags `> ₹2,000`).
6. `place_order` — Requires valid, unexpired, unused `confirmation_id` matching the current cart hash (+ `confirm_high_value: true` when total `> ₹2,000`).
7. `track_order` — Live simulator lifecycle (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).
8. `cancel_order` — Cancels orders in `PLACED`, `ACCEPTED`, or `PREPARING`.

## Feature Status

### Mandatory
- [x] **M1 Auth & Profile** — Google Sign-In (Firebase Auth) + isolated per-user profiles (address, diet: veg/jain/eggetarian/nonveg, allergens, budget) + opaque SHA-256 MCP tokens
- [x] **M2 Commerce API** — Seeded with exact dataset IDs (`R001`–`R120`, `D0001`–`D3000`), Haversine ETA, closed-restaurant blocking, deterministic order-status simulator
- [x] **M3 Remote MCP Server** — Official `@modelcontextprotocol/sdk` Streamable HTTP server at `/mcp`, all 8 tools with Zod schemas, per-user bearer auth, transactional `preview_order` → `place_order` confirmation ID flow
- [x] **M4 Genie Web Agent** — Multi-turn edits (`"make it two"`, `"swap for less spicy"`), clarifying questions on ambiguous prompts, mandatory preview + confirmation before ordering
- [x] **M5 Code-Enforced Guardrails** — Allergen alias blocking, strict diet compatibility, closed-restaurant blocking, `> ₹2,000` second-confirmation gate, 3-layer prompt-injection defense (strips all 8 injected restaurant descriptions)
- [x] **M6 Evals** — Reproducible script (`npm run eval`) running all **40** sample intents end-to-end

### Good to Have
- [x] **G1 Streaming replies with readable tool-call trace** — SSE streaming chat with expandable tool-call trace cards showing name, args, latency, and result summary
- [x] **G2 Preference memory** — Past order history powers `"Your usual from ...?"` one-click reorder chip
- [x] **G3 Live order tracking pushed into chat** — `GET /api/orders/:id/stream` SSE pushes real-time status progression directly into the chat banner and Orders tab

### Bonus
- [x] **Voice ordering** — Browser Web Speech API mic input (`en-IN`) + optional speech synthesis output toggle
- [x] **Hinglish support** — Understands Hinglish requests (`"kuch accha veg biryani dikhao under 350"`, `"do kar do"`, `"haan order kar do"`, `"bina peanut ke"`)
- [x] **Group orders** — Create a shareable link (`/?group=CODE`) so friends add dishes into a shared basket, then pull safe items into your cart
- [x] **Time-of-day suggestions** — Context-aware greeting and cuisine suggestions aligned to IST meal times

## Verification & Eval Results (M6)

### Guardrail & MCP Verification

```bash
npm test                                    # guardrail, contract & injection unit/integration tests
npm run test:mcp                            # 15-scenario real MCP SDK Client suite against live /mcp
npm run eval                                # all 40 intents in-process
EVAL_BASE_URL=https://twiggy-genie-574664627494.asia-east1.run.app npm run eval
```

- **Guardrail Test Suite (`npm test`):** **6 / 6 passed** — exact dataset IDs (`R001`–`R120`, `D0001`–`D3000`), diet rules (`veg`, `jain`, `eggetarian`, `nonveg`), allergen aliases (`peanuts`, `prawns`, `milk`, `soya`), all 8 dataset prompt-injection descriptions sanitized, closed-restaurant blocking (`R013`), missing/invalid/stale/reused confirmation ID rejection, `> ₹2,000` second-confirmation gate, cross-user `FORBIDDEN` isolation, and cancellation.
- **Real MCP SDK Client Suite (`npm run test:mcp`):** **15 / 15 passed** live against `https://twiggy-genie-574664627494.asia-east1.run.app/mcp` using `@modelcontextprotocol/sdk` `Client` + `StreamableHTTPClientTransport`, verifying `401` unauth rejection, typed **`inputSchema` + `outputSchema` + `structuredContent`** on all 8 tools, prompt-injection stripping (`R007`, `R023`, `R041`), closed-restaurant rejection (`R013`), allergen & diet traps (`D0010`, shellfish, non-Jain), invalid/replayed confirmation IDs, `> ₹2,000` high-value gate, cross-user `FORBIDDEN` isolation, and `cancel_order`.

### 40-Intent Evaluation (`npm run eval`)

| Run | Task Success | Constraint Violations | Avg Tool Calls | Avg Latency | Est. Cost |
|---|---|---|---|---|---|
| **Baseline (Run 1, local)** | 35 / 40 (87.5%) | 5 | 2.08 | 269 ms | $0.00 |
| **After Fixes (Run 2, local)** | **40 / 40 (100.0%)** | **0** | **2.48** | **192 ms** *(2–6 ms steady-state)* | **$0.00** |
| **Live Cloud Run HTTP (25 intents)** | **25 / 25 (100.0%)** | **0** | **2.48** | **1,092 ms** *(round-trip HTTP)* | **$0.00** |

**What failed in Run 1 and what we changed:**
1. **Intent #05** (`"order 10 paneer biryanis for the office"`, Pune) failed `MISSING_HIGH_VALUE_GUARD`: Pune had no dish literally named `"paneer biryani"`, so the agent reported 0 matches instead of broadening the non-allergen compound query (`paneer biryani` → `biryani`), staging qty 10, and triggering the `> ₹2,000` confirmation warning. *Fix:* added compound-term fallback in `server/agent.js` while keeping diet, allergen, and known allergen-trap terms (`prawn curry`, `egg fried rice`) strictly unrelaxed.
2. **Intents #17, #24, #31, #38** (`"chinese food, I am allergic to soy"`) crashed with `Cannot read properties of undefined (reading 'id')`: `searchRestaurants()` returned restaurants matching the cuisine even when `top_matching_dishes` was empty after soy allergen filtering. *Fix:* required `matchingDishes.length > 0` in `server/commerce.js` and guarded restaurant selection on non-empty safe dishes in `server/agent.js`.

## Security Notes

- Prototype **Firestore Security Rules** (`firestore.rules`) were independently audited (**5/5**) and deployed to the named database `twiggy-genie-db`. Review and adjust rules before broad production rollout.
- No secrets, API keys, or service-account JSON files are committed to this repository.

## AI Usage Log

Built with Antigravity AI coding assistant for architecture scaffolding, React UI components, deterministic guardrail & eval harness authoring, Firestore rules review, and Cloud Run deployment verification. All core contracts, dataset IDs, safety logic, and eval results were executed and verified directly against the provided `twiggy_genie_v1.zip` dataset.
