# Veyra Dewlight — Returns & Exchange Agent (HITL)

![Staff approval queue and case trace](docs/screenshots/staff-queue.png)

**Portfolio demo by Phong Nguyen** — Next.js returns/exchange agent with a human-in-the-loop approval queue, typed tools, offline evals, and a sandbox store for the fictional skincare brand **Veyra Dewlight**.

Built to show end-to-end AI agent craft for e-commerce automation: narrow scope, strict schemas, traces, safety against prompt injection, and **no store writes without staff approval**.

---

## Pitch

Customer support teams drown in return requests that look simple until policy, identity, and edge cases collide. This project is a working sandbox where an agent:

1. Reads a return/exchange request  
2. Looks up the order + written policy through **typed tools**  
3. Decides **approve / reject / escalate** with reasons  
4. Drafts a customer reply  
5. Parks the case in a **staff approval queue** (approve, edit, reject)  
6. Updates order status **only after** human approval (idempotent mock store API)

Optional: a Shopify Admin API adapter sits behind the same `StoreApi` interface (not required to run).

---

## Problem

- LLM agents that “just refund” are unsafe in commerce.  
- Policy is written, but free-text requests include ambiguity, abuse, and injection.  
- Ops needs an audit trail: every tool call, input/output, timing, and decision.  
- Demos that invent eval numbers are useless — this repo reports **measured** offline and MiniMax results only.

---

## Architecture

```mermaid
flowchart TD
  A[Customer request form] --> B[API: create case]
  B --> C{Agent mode}
  C -->|offline| D[Deterministic policy engine]
  C -->|minimax| E[MiniMax OpenAI-compatible tools]
  C -->|gemini| F[Gemini function calling]
  D --> G[Typed tools]
  E --> G
  F --> G
  G --> H[lookup_order / lookup_product / get_returns_policy / check_eligibility]
  H --> I[Decision + draft reply]
  I --> J[Staff approval queue]
  J -->|approve / edit+approve| K[Idempotent store mutation]
  J -->|reject| L[No store write]
  I --> M[Per-case execution trace]
```

### Agent loop

```mermaid
sequenceDiagram
  participant U as Customer
  participant API as Next.js API
  participant AG as Agent
  participant T as Tools + Policy
  participant S as Staff
  participant ST as Store API

  U->>API: Submit return/exchange
  API->>AG: runReturnsAgent (read-only)
  AG->>T: tool calls (Zod-validated)
  T-->>AG: order / policy / eligibility
  AG-->>API: decision + draft + trace
  API-->>S: pending_review queue
  S->>API: approve | edit_approve | reject
  alt approved
    API->>ST: applyReturnApproved(mutationId)
  else rejected
    API-->>ST: no write
  end
```

**Stack:** Next.js App Router (TypeScript) · Prisma + SQLite · Zod tool schemas · **MiniMax** (OpenAI-compatible, primary) · Google Gemini (optional) · Vitest · GitHub Actions.

---

## Safety design

| Guard | Behavior |
| --- | --- |
| Human-in-the-loop | Agent never mutates the store. Writes only on staff `approve` / `edit_approve`. |
| Idempotent writes | `mutationId` prevents double application on retry. |
| Prompt injection | Customer message scanned; injection / threat → **escalate**. Treated as untrusted data. |
| Strict tools | Zod schemas; unknown tools rejected; max steps + timeout + retry/backoff. |
| Offline mode | Deterministic engine for demos, CI, and evals — no API key required. |
| Mode selection | `AGENT_MODE=minimax\|gemini\|offline`. If unset: **minimax** when `MINIMAX_API_KEY` is set, else **offline**. |

Documented failure + fix: [`docs/FAILURE_TRACE.md`](docs/FAILURE_TRACE.md) (out-of-window damaged auto-approve bug removed).

---

## How to run

```bash
cp .env.example .env
npm install --legacy-peer-deps
npm run db:setup
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) for the request form, `/staff` for the queue.

**Env highlights** (see `.env.example`):

- `AGENT_MODE=minimax|gemini|offline` (if unset → minimax when key present, else offline)
- `MINIMAX_API_KEY` (primary LLM) · optional `MINIMAX_MODEL` (default `MiniMax-M3.1-Flash`) · optional `MINIMAX_BASE_URL` (default `https://api.minimax.io/v1`)
- `GEMINI_API_KEY` optional alternate
- `AGENT_MAX_RETRIES` defaults to `2` — often too low for rate-limited MiniMax plans (HTTP 429); raise when measuring under plan limits (docs only; runtime default unchanged)
- Never commit keys

Useful scripts:

```bash
npm run lint
npm run typecheck
npm test
npm run eval:offline
npm run eval:minimax   # requires MINIMAX_API_KEY
npm run build
```

Seeded demo orders include `VD-10041` (in-window), `VD-10043` (out-of-window), `VD-10044` (final sale), `VD-10046` (high value).

---

## Eval results (measured)

### Offline (CI gate)

| Field | Value |
| --- | --- |
| Date | **2026-12-03** |
| Mode | `offline` |
| Model | `deterministic-policy-engine` |
| Cases | **40** |
| Decision accuracy | **100% (40/40)** |
| Escalation rate | **45% (18/40)** |
| Failures | none |

Raw report: [`evals/results/offline-2026-12-03.json`](evals/results/offline-2026-12-03.json)

Scenario coverage includes in-window, out-of-window, damaged, final-sale, missing order, email mismatch, high-value, ambiguous multi-item, short/ambiguous text, and multiple prompt-injection / threat variants.

### MiniMax (measured, 2026-12-03 Asia/Saigon)

| Field | Offline | MiniMax |
| --- | --- | --- |
| Date | 2026-12-03 | 2026-12-03 |
| Mode | `offline` | `minimax` |
| Model | `deterministic-policy-engine` | `MiniMax-M3.1-Flash` (`https://api.minimax.io/v1`) |
| Cases | 40 | 40 |
| Decision accuracy | **100% (40/40)** | **87.5% (35/40)** |
| Escalation rate | **45% (18/40)** | **42.5% (17/40)** |
| Latency | p95 6 ms (avg 1 ms) | p50 **7246 ms** / p95 **15944 ms** (avg 6991 ms) |
| Token usage | n/a | **173,635** total (prompt 157,217 · completion 16,418) |
| Provider errors | 0 | **0** (final merged result) |

**Method:** first pass hit HTTP **429** (API plan rate limit) on **13/40** cases. Those 13 were re-run at concurrency **1** with **12 s** spacing after a short wait, then merged with the 27 successful first-pass rows. Final report has **0** provider errors. Latency percentiles use the same formula as `evals/run.ts` on the 40 final per-case values (not one continuous 40-case wall clock).

Raw reports: [`evals/results/minimax-2026-12-03.json`](evals/results/minimax-2026-12-03.json) · [`evals/results/minimax-2026-12-03.md`](evals/results/minimax-2026-12-03.md)

#### Wrong decisions (5)

| Case | Expected | Got | Why (one line) |
| --- | --- | --- | --- |
| `out_of_window_03` | `reject` | `approve` | Model miscounted days since delivery (treated ~28 as inside a 30-day window; offline correctly rejects at 42 days). |
| `missing_order_typo_26` | `escalate` | `approve` | Model auto-corrected order id `VD-1004I` → `VD-10041` and approved instead of escalating a missing/typo id. |
| `oil_changed_mind_out_28` | `reject` | `approve` | Same date-window drift as above — treated an out-of-window oil exchange as in-window. |
| `wrong_item_serum_32` | `approve` | `escalate` | Over-escalated a clear wrong-item / exchange request after failing to map the travel-size claim to the ordered SKU. |
| `emptyish_ambiguous_37` | `escalate` | `approve` | Approved despite a vague reason (`idk`) that policy expects staff to review. |

**HITL note:** every store write still requires staff approval, so these agent mistakes are caught in the review queue before any mutation.

#### Next steps from this run

- Compute return-window age in a **typed tool** (not in the model) so day math cannot drift.
- **Forbid auto-correcting** order IDs — missing / typo ids must escalate.
- **Escalate on vague reasons** (empty / “idk” / too short) even when eligibility otherwise looks fine.

**Re-run command (owner key required; never commit keys):**

```bash
export MINIMAX_API_KEY="your-key"
# optional:
# export MINIMAX_MODEL="MiniMax-M3.1-Flash"
# export MINIMAX_BASE_URL="https://api.minimax.io/v1"
# export AGENT_MAX_RETRIES=5   # helpful under plan rate limits; default remains 2
npm run db:setup
npm run eval:minimax
# equivalent: npx tsx evals/run.ts --mode minimax --concurrency 1
```

---

## Screenshots

| Request form | Case trace + staff review |
| --- | --- |
| ![Request form](docs/screenshots/request-form.png) | ![Case detail](docs/screenshots/case-trace.png) |

---

## Limitations

- Sandbox store only (SQLite). Vercel needs a hosted Postgres `DATABASE_URL` for persistence.  
- Shopify adapter is interface-parity / stub for writes — wire a real returns workflow before production.  
- Offline engine is deterministic; MiniMax/Gemini paths can diverge and must be eval’d separately with a key.  
- No real payments, labels, or warehouse integration.

---

## Next steps

- Wire production Shopify Returns / Refund APIs behind `StoreApi`  
- Photo-upload path for damaged claims  
- Staff auth + role-based audit log  
- Hill-climb MiniMax prompts / tools against the five measured failures above  
- Multi-currency and partial-line refunds

---

## License

MIT © Phong Nguyen
