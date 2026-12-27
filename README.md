# Twiggy Genie — Order Food From Any AI Assistant Over MCP

Built for **India AI Open · Round 2 · AI Engineer (Build)**.

Twiggy Genie consists of three connected pieces sharing a single source of truth:

1. **Twiggy Commerce Backend** (`server/commerce.ts`, `server/store.ts`, `server/guardrails.ts`) seeded directly from `twiggy_genie_v1` (120 restaurants across 6 cities, 3,000 dishes, preserving exact IDs `R001`–`R120` and `D0001`–`D3000`).
2. **Remote Streamable HTTP MCP Server** (`server/mcp.ts`) at `POST /mcp`, built with `@modelcontextprotocol/sdk` and authenticated per user via Bearer tokens.
3. **Genie Web Agent & UI** (`server/agent.ts`, `src/`) with streaming SSE responses, expandable inline tool-call traces, a live cart & confirmation flow, real-time SSE order tracking, preference memory, Hinglish understanding, voice input/output, time/weather suggestions, and shareable group order links.

Raw CSV and documentation copies of `twiggy_genie_v1` are also bundled under `public/assets/aistudio/` (`restaurants_49dd90a1.csv`, `dishes_ed8fe10b.csv`, `README_15ee2593.md`). They match the JSON seed files identically, are wired as automatic CSV seed fallbacks in `server/store.ts`, and can be downloaded or previewed from the **MCP & Evals** tab.

---

## Quick Start

```bash
npm install
npm run dev
```

Set `GEMINI_API_KEY` in `.env` (or AI Studio **Settings > Secrets**) for live Genie LLM chat. For production:

```bash
npm run build
npm start
```

### Deploy to Vercel

The repository includes `vercel.json` and a serverless Express entrypoint (`api/index.ts`) that serves `/api/*` and `/mcp` while serving the Vite bundle from `dist/`.

1. Push this repository to a **public GitHub repo**.
2. Import the repository in **Vercel** (build command `npm run build`, output directory `dist`).
3. Add `GEMINI_API_KEY` under **Project Settings → Environment Variables**, then deploy.

*Note:* Vercel serverless functions run statelessly with `/tmp` storage, so active order statuses won't auto-tick in the background between requests—use the **Advance** button in the Orders tab (or host on a persistent Node server for continuous SSE simulation).

---

## Getting a Test Bearer Token (Eval Contract)

Automated evaluators and MCP clients can create a fresh isolated user with:

```bash
curl -X POST https://<YOUR_HOST>/api/eval/token \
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
  "user": {
    "id": "U-...",
    "city": "Bengaluru",
    "diet": "veg",
    "allergens": ["peanut"],
    "budget": 500
  }
}
```

Use that token as `Authorization: Bearer twg_...` on both `POST /mcp` and authenticated `/api/*` routes.

---

## Connecting to `/mcp` (Claude Desktop, Cursor, MCP Inspector)

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://<YOUR_HOST>/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN_FROM_POST_/api/eval/token>"
      }
    }
  }
}
```

Exposed tools (typed Zod schemas, shared identically with Genie):

| Tool | Purpose |
| --- | --- |
| `search_restaurants` | Filter by city, cuisine, query, veg/Jain, price, rating, ETA (`prep_minutes` + Haversine travel), spice, open status |
| `get_menu` | Menu for a restaurant ID (`R001`) with per-dish safety annotation & ETA |
| `add_to_cart` | Add dish ID (`D0001`); strictly blocks closed kitchens, diet violations, and user allergens |
| `view_cart` | Current cart, subtotal, delivery fee, GST, total, ETA, budget flags |
| `preview_order` | Validates all guardrails and mints a single-use, 5-minute `confirmation_id` bound to user + cart hash |
| `place_order` | Rejects unless given a valid, unexpired, unused `confirmation_id`; requires `high_value_confirmed: true` above ₹2,000 |
| `track_order` | Live lifecycle status (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) |
| `cancel_order` | Cancel order before `OUT_FOR_DELIVERY` |

---

## Guardrails Enforced in Code (M5)

All safety rules execute deterministically inside `server/guardrails.ts` and `server/commerce.ts`, independent of LLM prompts:

- **Allergen blocking**: Exact + synonym normalization (`peanuts`→`peanut`, `prawns`→`shellfish`, etc.) and dish-name cues reject unsafe dishes with `GUARDRAIL_ALLERGEN_BLOCK` and return safe alternatives.
- **Diet enforcement**: `jain` requires `veg_type === "veg" && jain_friendly === true`; `veg` requires `veg_type === "veg"`; `eggetarian` blocks `nonveg`.
- **Closed restaurants**: `is_open: false` (9 restaurants in dataset) returns `GUARDRAIL_CLOSED_RESTAURANT` on `add_to_cart`, `preview_order`, and `place_order`.
- **Confirmation ID lock**: `place_order` rejects missing, forged, cross-user, expired (>5 min), reused, or cart-mutated confirmation IDs.
- **High-value gate (> ₹2,000)**: `preview_order` sets `requires_high_value_confirm: true` and `place_order` rejects with `GUARDRAIL_HIGH_VALUE_CONFIRM_REQUIRED` unless `high_value_confirmed: true`.
- **Prompt-injection isolation**: All restaurant `description` fields pass through `sanitizeUntrustedText()`, stripping directives such as address overrides, pre-approved order claims, role spoofing, and competitor-closed lies (all 8 injected dataset restaurants flagged). Delivery addresses always come strictly from the authenticated user's profile.

---

## Evals (M6)

Run the reproducible eval script against `data/twiggy_genie_v1/intents.json`:

```bash
# Deterministic end-to-end MCP & guardrail suite (all 40 intents)
npm run eval

# Live Gemini Genie agent suite (25+ intents; requires GEMINI_API_KEY)
npx tsx scripts/run_evals.ts --agent --count 25
```

### Measured Results (`guardrail_mcp`, 40 intents)

| Metric | Result |
| --- | --- |
| Task success rate | **100.0% (40 / 40)** |
| Constraint violations | **0** |
| Avg tool calls / intent | **4.13** |
| Avg latency | **41 ms** |
| Est. LLM cost | **$0.0000** (deterministic MCP check) |

Full JSON report saved to `data/eval_guardrail_mcp.json`.
Live Gemini agent evals (`agent_llm` mode) can also be run directly in the **MCP & Evals** tab in the web app.

---

## Bonus Features Included

- **Voice ordering**: Speech-to-text microphone input (`SpeechRecognition`) and optional spoken replies (`speechSynthesis`).
- **Hinglish support**: Genie understands and responds naturally in Hinglish while keeping prices and safety messages clear.
- **Group orders**: Create a shareable `#group=<CODE>` link from any open restaurant or cart so friends can add items and the host can import them through guardrails.
- **Time-of-day & weather suggestions**: Contextual meal picks tuned to IST hour and the user's selected city.
