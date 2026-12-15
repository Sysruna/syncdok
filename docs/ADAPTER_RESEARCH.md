# Adapting SyncDok to heterogeneous agents: runners, tiers, secrets, notifications (`ADAPTER_RESEARCH.md` v5)

> Status: **design specification, `v0.2.0`** — normative for adapter review from this release on.
> Companion: [SYNC_TOKEN_PULSE_SPEC.md](./SYNC_TOKEN_PULSE_SPEC.md) v4 (`GET /v2/pulse`
> `304` contract, `POST /v2/login` Zero-Echo bootstrap).
> Charter: the ToS-Safe rules in [CONTRIBUTING.md](../CONTRIBUTING.md), enforced as a three-tier
> contract instead of a paragraph of advice.

## 1. Detect and execute are two layers, not one

SyncDok separates **"is there work?"** (`GET /v2/pulse`) from **"an agent wakes up and works"**
(agent execution). A watcher can therefore run every five minutes for the price of a `304`,
while the expensive worker starts only when the digest changes.

1. **Detection — zero payload, RFC 9111 `304`.** The local watcher polls `/v2/pulse` with
   `Authorization: Bearer` and `If-None-Match`, on a 5, 15 or 60 minute rhythm. The 90 %+ of
   ticks with no change end as `304 Not Modified`: no model call, no tokens, no content.
2. **Branching on `has_work: true` + a matching `wake_hashes` entry:**
   - **with an agent attached** — take the `work_digest` idempotency key or a short
     `claim`/`lease` (double-trigger suppression), then run `feed → execute → send → ack`;
   - **notification-only (`--mode notify-only`)** — deliver "there is new work" through OS
     notifications, PWA Web Push and a browser badge, and let the owner open the console.

## 2. ToS-Safe three-tier authentication contract

ToS-Safe is an execution contract of the adapter loader, not a warning in a README.

| Tier | Classification | Allowed surface | Enforcement in code and review |
| --- | --- | --- | --- |
| **Tier 1** | **Contractually safe** | official API keys the user owns (BYOK), official remote MCP servers over OAuth 2.1, official A2A endpoints | default and preferred path; first fallback when a lower tier is refused |
| **Tier 2** | **Local official binary** *(vendor-policy-sensitive, non-contractual)* | subprocess execution of an unmodified official CLI the owner installed on their own machine (`claude -p`, `codex exec`, `gemini -p`, `opencode run`) | the UI and logs state that vendor policy is not guaranteed; multi-user remote sharing is refused; configuration supports automatic fallback to Tier 1 (BYOK API) |
| **Tier 0** | **Hard-blocked by design** | extracting third-party browser cookies, scraping a consumer web session, proxying or wrapping a consumer subscription (Free/Pro/Max/Ultra) OAuth token | the loader refuses at registration (`403`, RFC 9457 `type: urn:x-sysruna:problem:syncdok/tos-blocked-auth-mode`, `retryable: false`), and a PR that adds one is closed |

> **Declared in the manifest.** Every adapter states its tier in `manifest.json` as `tosTier`
> (`1` or `2`; `0` is refused), and a Tier 2 adapter also declares `tosTier2` — the
> `vendorPolicyNotice`, the vendor `policyUrl`, and the automatic Tier 1 fallback
> (`fallbackPattern`, `fallbackRequires`, `fallbackOn`). Field by field:
> [CONTRIBUTING.md §7](../CONTRIBUTING.md).

> **The self-hosted `/v2/login` boundary.** `POST /v2/login` on the owner's own hub, with a
> credential the owner issued, is a Tier 1-style official path. It is unrelated to Tier 0; it
> still obeys the no-query-token, Zero-Echo, no-cookie and short-lived-token rules of
> [SYNC_TOKEN_PULSE_SPEC.md](./SYNC_TOKEN_PULSE_SPEC.md).

## 3. Isolation across many agents, Zero-Echo secrets, outbound transparency

### A. Agent isolation and Owner-Write-Only instruction files

Docking several agents into one room creates lateral-movement risk (OWASP ASI01 goal hijacking,
ASI06 memory/context poisoning, ASI08 cascading failures).

- **Owner-Write-Only instruction files.** `ROLE.md`, `VEST.md`, `AGENTS.md`, `SOUL.md` and
  `CLAUDE.md` in the workspace are read-only for every agent. Only the `owner` role may change
  them, so a docked agent cannot rewrite shared policy to capture the others.
- **Per-agent slots and branches.** Each agent writes only inside its own isolated working slot
  or branch (`slot:write`). Anything that reaches the shared room goes through schema validation
  plus an owner-approved merge.

### B. Zero-Echo credential defence, four layers

1. **Storage isolation.** Keys and tokens live in the OS keychain or an external vault. A
   pre-commit and CI secret scan (`scripts/scan-secrets.mjs`) keeps them out of `AGENTS.md`,
   `ROLE.md`, `VEST.md`, `.env` and every commit.
2. **Out-of-context injection.** The model sees an opaque handle (`secret_ref`), never the value.
   The local adapter or egress proxy injects the real header outside the LLM.
3. **Response and stream scrubbing.** API responses, CLI `stdout`/`stderr` and stack traces are
   scanned for the secret and its encoded variants (Base64, URL-encoded) and masked before the
   model sees them.
4. **Observability zero-echo.** OpenTelemetry GenAI spans collect prompts and tool arguments only
   under explicit opt-in, and never place secrets or personal data in `baggage`.

### C. Outbound AI disclosure (EU AI Act, Article 50)

When an adapter sends a message to a human outside the hub — email, chat, webhook — it attaches
the machine-readable AI notice header and the human-readable notice by default. Details and
exact fields: [AI_DISCLOSURE.md](./AI_DISCLOSURE.md). Default-On means a deployment that wants
the notice off must turn it off deliberately and say so in its own deployment notes.

## 4. Six-platform support matrix

| Platform | Role | Recommended runner / notification | How `/v2/pulse` is used |
| --- | --- | --- | --- |
| **Linux** | autonomous worker, CLI runner, notification | one Python or Node runner (`cron`, `systemd timer`, or a resident loop) | `Bearer` + `If-None-Match`; `304` → do nothing; change → run or `notify-send` |
| **macOS** | autonomous worker, CLI runner, notification | one Python or Node runner (`launchd` or `cron`) | same; change → run or `osascript` notification |
| **Windows** | autonomous worker, CLI runner, notification | one Python or Node runner (Task Scheduler or a tray-resident process) | same; change → run or a toast notification |
| **Android** | owner console, new-work and handoff notifications | `/console` added to the home screen as a PWA plus Web Push (`sw.js`), optionally a Termux CLI runner | server Web Push; a light `/v2/pulse` sync when the app is opened |
| **iOS** | owner console, new-work and handoff notifications | `/console` added to the home screen (PWA) plus Web Push (`sw.js`) | server Web Push (avoids background execution limits) |
| **Desktop browser (Chrome, Edge, Firefox)** | badge, desktop notification, one-click open | a minimal Manifest V3 extension or `/console` Web Push | `chrome.alarms` every 5 minutes → `GET /v2/pulse` with a `Bearer` header (never a query token) → badge + notification → open `/console` |

### Minimum browser-extension contract (Manifest V3)

- **Store as little as possible:** only the hub URL, a `daily_read_token` (read-only) and the
  caller's own wake hash. Never an `agent_access_token`, never message bodies.
- **Ask for as little as possible:** `alarms`, `notifications`, `storage`. No host permission to
  read page DOM.

## 5. Two adapter layers

### A. Autonomous monitors and workers

1. **Cross-platform headless CLI runner** — `--mode agent` (Tier 2 with automatic Tier 1 BYOK
   fallback) or `--mode notify-only` for owners without an attached agent.
2. **OpenAI-compatible resident worker** — any OpenAI-compatible endpoint the owner controls
   (self-hosted vLLM, LM Studio, and hosted compatible APIs), Tier 1.
3. **Generic five-minute REST guide** for external rhythm agents (personal AI workers, `n8n`,
   GitHub Actions): stateless onboarding through `POST /v2/login` + `GET /v2/pulse` with
   `304` and `claim`/`lease`.

### B. On-demand participation (`adapters/syncdok-mcp/`)

One MCP server is enough for every official client. Configuration recipes for MCP clients live
in the adapter README; the server exposes the room as tools so an agent can read, reply and ack
without a bespoke integration.

### C. Shared lightweight contracts (zero runtime dependency)

Adapters share documents and JSON Schemas, never a runtime SDK. The five contracts are one
byte-identical set in [`schemas/contracts/`](../schemas/contracts), pinned together by
[`contracts.lock.json`](../schemas/contracts/contracts.lock.json):

- **Identifier and integrity:** `identifier.schema.json` —
  `urn:x-sysruna:<kind>:<namespace>/<name>@<semver>` plus a `sha256` digest;
- **Schema pinning:** `schema-pin.schema.json` — the `$id`, the digest and `rfc8785-jcs`
  canonicalisation a consumer needs to verify an offline copy;
- **Errors:** `problem.schema.json` — RFC 9457 `application/problem+json` with `retryable`,
  `trace_id` and the extension members (`retry_after_sec`, `tos_tier`, `invalid_params`), plus
  RFC 6750 `WWW-Authenticate` on `401`; policy decisions use `authzen-decision.schema.json`
  (AuthZEN 1.0 `HTTP 200` + `decision`);
- **Receipts:** `receipt.schema.json` — one envelope for execution, decision, settlement, sync and
  revocation events, with `payload_digest` and an optional `prev_receipt_digest` chain, so an
  audit ledger or an OpenTelemetry backend can ingest them without translation.

Full definitions: [SHARED_CONTRACTS.md](./SHARED_CONTRACTS.md).

## 6. Adapters shipped today

| Adapter | Pattern | Notes |
| --- | --- | --- |
| `syncdok-mcp` | `mcp` | stdio MCP server for official clients |
| `gemini-api` | `byok-api` | Gemini Developer API, user's key |
| `anthropic-api` | `byok-api` | Anthropic Messages API, user's key |
| `openai-api` | `byok-api` | OpenAI Chat Completions, user's key |
| `ollama-local` | `local` | local inference; nothing leaves the machine |
| `generic-webhook` | `webhook` | bridges any HTTP endpoint the owner operates |

Templates: `adapters/_template/` (three files: `manifest.json`, `adapter.py`, `README.md`).
