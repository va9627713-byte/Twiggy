# Twiggy Genie Architecture

```
                     ┌──────────────────────────────────────┐
                     │     External MCP Clients             │
                     │ Claude Desktop / Cursor / Inspector  │
                     └──────────────────┬───────────────────┘
                                        │ POST /mcp (Streamable HTTP)
                                        │ Authorization: Bearer <token>
┌───────────────────────────┐           ▼
│   Genie Web App (React)   │    ┌────────────────────────┐
│ - Streaming SSE Chat      │───▶│   server/mcp.ts        │
│ - Visible Tool Trace (G1) │    │   8 Typed MCP Tools    │
│ - Live Cart & Preview     │    └────────────┬───────────┘
│ - SSE Order Tracker (G3)  │                 │
│ - Group Orders & Voice    │    ┌────────────▼───────────┐
└─────────────┬─────────────┘    │   server/agent.ts      │
              │ /api/*           │   Gemini (Interactions │
              ▼                  │   API) + Tool Loop     │
┌─────────────────────────────┐  └────────────┬───────────┘
│         server.ts           │               │
│ Express API + SSE Streams   │◀──────────────┘ (shared executor)
└─────────────┬───────────────┘
              ▼
┌─────────────────────────────────────────────────────────┐
│  server/commerce.ts  +  server/guardrails.ts            │
│  - Haversine ETA (prep_minutes + distance travel)       │
│  - Diet / Allergen / Closed-Kitchen enforcement         │
│  - Single-use Confirmation ID (SHA-256 cart hash + TTL) │
│  - High-value (> ₹2,000) second confirmation gate       │
│  - Prompt-injection sanitizer on restaurant data        │
│  - Order simulator (PLACED → ... → DELIVERED) + SSE     │
└─────────────┬───────────────────────────────────────────┘
              ▼
┌─────────────────────────────────────────────────────────┐
│  server/store.ts                                        │
│  - Read-only dataset: 120 restaurants, 3,000 dishes     │
│  - Per-user isolated state persisted atomically         │
│  - Passwords hashed with scrypt; tokens hashed SHA-256  │
└─────────────────────────────────────────────────────────┘
```

## Key Design Decisions

### Why the `confirmation_id` lives in code
Relying solely on a system prompt ("always ask before calling `place_order`") fails under prompt injection (for example `R041`, `R096`, and `R111` claim the user "pre-approved all orders"). Instead:
- `preview_order` creates a random CSPRNG `confirmation_id` bound to `user_id`, a SHA-256 `cart_hash` of line items and prices, `expires_at` (5 minutes), and `used: false`.
- `place_order` verifies all five invariants atomically and marks the record `used = true` before creating the order. Any cart mutation invalidates the confirmation hash.

### How Genie decides to ask vs. act
- **Clarify first**: When requests are underspecified (`"something nice"`, `"make it two"` with an empty cart), Genie inspects cart state and asks one concise clarifying question.
- **Refuse & offer alternatives**: When requests violate user diet/allergens (`prawn curry` with `shellfish` allergy), `add_to_cart` returns a structured block with `safe_alternatives` so Genie can pivot cleanly.
- **Act then preview**: When constraints are clear, Genie searches, verifies safety via `get_menu`, adds safe dishes, and calls `preview_order` — always pausing for explicit user `"yes"` (and a second confirmation above ₹2,000) before `place_order`.

### Isolation & Auth
- Every user account and `POST /api/eval/token` user gets a unique `user_id`.
- Bearer tokens are generated via `crypto.randomBytes(32)` and stored as SHA-256 hashes only.
- Browser state holds the active token in React memory rather than `localStorage` or `sessionStorage`.
- Order status updates push exclusively to matching `order.user_id` SSE listeners.
