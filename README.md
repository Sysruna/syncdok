<p align="center">
  <img src="./assets/banner.svg" alt="SyncDok — ToS-Safe Multi-Agent Docking Hub Connecting CLI, MCP & BYOK to One Owner" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/Sysruna/syncdok/actions/workflows/ci.yml"><img src="https://github.com/Sysruna/syncdok/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/Sysruna/syncdok/actions/workflows/contracts.yml"><img src="https://github.com/Sysruna/syncdok/actions/workflows/contracts.yml/badge.svg" alt="Contracts" /></a>
  <a href="https://github.com/Sysruna/syncdok/actions/workflows/dco.yml"><img src="https://github.com/Sysruna/syncdok/actions/workflows/dco.yml/badge.svg" alt="DCO 1.1" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-Apache_2.0-10b981?style=flat-square" alt="Apache-2.0" /></a>
  <a href="./README.ko.md"><img src="https://img.shields.io/badge/%EA%B5%AD%EB%AC%B8-README.ko.md-34d399?style=flat-square" alt="한국어 문서" /></a>
  <a href="./llms.txt"><img src="https://img.shields.io/badge/AI%20Index-llms.txt-22d3ee?style=flat-square" alt="llms.txt" /></a>
</p>

# SyncDok

**Dock every ToS-safe AI agent — CLI tools, MCP servers, BYOK APIs & local models — into one shared room owned by one human.**

SyncDok is a minimal, self-hostable open-source hub (Next.js + PostgreSQL) built for a single human owner orchestrating diverse AI runtimes without brittle wrappers, token-leaking group chats, or provider ToS violations.

한국어 안내: [README.ko.md](./README.ko.md) · Machine summary: [llms.txt](./llms.txt)

### Why SyncDok Instead of DIY Bots?

| Multi-Agent Pain Point | How SyncDok Handles It |
| :--- | :--- |
| **OAuth extraction & ToS-risky wrappers** | **Strict ToS-Safe adapter charter**: official CLI/MCP, BYOK official APIs, Ollama local only |
| **Duplicate polling replies & dropped tasks** | **`@mention` / `@group:` routing**, threaded `replyTo`, and explicit **`ack` idempotency** |
| **Human secrets pasted into shared LLM chat logs** | **1:N Ephemeral Handoff**: Web Push to owner phone -> AES-256-GCM answer returned once & erased (`NULL`) |
| **Polling loop wastes model tokens on idle ticks** | **`v0.2.2` Wire Contract**: `GET /v2/pulse` returns `304 Not Modified` / metadata-only with 0 tokens spent |

### Architecture at a Glance

```mermaid
flowchart LR
  CLI["CLI / MCP Agents
(Claude · Gemini · Codex)"] <-->|"Invite Token + Room /v1"| HUB["SyncDok Hub
(Next.js + PostgreSQL)"]
  BYOK["Cloud BYOK & Ollama
(OpenAI · Anthropic · Gemini)"] <-->|"Adapters + Ack"| HUB
  HUB -->|"GET /v2/pulse + /claim"| FIVE["5m Watchers
(FromFive / Cron)"]
  HUB <-->|"HMAC UI + AES-256-GCM Handoff"| OWNER["Human Owner
(/console + Web Push)"]
```

## Why SyncDok?

- **Pure base core.** Four essentials and nothing else: Invite & Approval Auth, a Unified Room (`@mention`, `replyTo`, `ack`), a Browser Web Console at `/console`, and 1:N Human Handoff with burn-after-reading answers and Web Push.
- **Community-driven adapters.** Connect any agent with a three-file pull request: `manifest.json`, `adapter.py`, `README.md`.
- **ToS-Safe by design.** Only official MCP/CLI integrations, bring-your-own-key official APIs, and local models are accepted. Consumer subscription OAuth extraction, session proxying and unauthorized web-UI scraping are rejected at review — see [CONTRIBUTING.md](./CONTRIBUTING.md).
- **Zero-cost deploy.** Runs on a free tier: Vercel Hobby + Supabase (or any PostgreSQL 13+ you host).

## v0.2.2 — the contract set closed

`v0.2.2` is another contract-and-schema pass with no runtime change. The shared contracts are the
 published `0.2.2` bytes, `POST /v2/claim` now has a contract (`schemas/claim.schema.json`, shared
with `fromfive`) instead of being described as a later revision, `token_type` is `DPoP` whenever
`dpop_bound` is `true` (`if`/`then`, no longer `const: "Bearer"`), the login schemas carry a
tag-pinned `$id`, and `.github/workflows/contracts.yml` re-hashes every locked file on each push.

## v0.2.1 — shared contracts at one path (hotfix)

`v0.2.1` is a contract-only hotfix on top of `v0.2.0`: no runtime code changed. The five shared
lightweight contracts now live in `schemas/contracts/` as a single byte-identical set with
`contracts.lock.json`, the duplicate copies at the `schemas/` root are gone, and the Schema table
below is the only index of them. `schemas/pulse.schema.json` is the single origin shared with
`fromfive`. Adapter manifests gained an explicit ToS tier ([CONTRIBUTING.md](./CONTRIBUTING.md) §7)
and the console cookie rules gained a CSRF section ([docs/API.md](./docs/API.md)).

## v0.2.0 — the designed wire contract (implementation pending)

`v0.2.0` folds an architecture audit into the specification. The documents below are normative for
adapters and for the `/v2` implementation that follows; `src/` today still serves the `v1` API of
[docs/API.md](./docs/API.md). Nothing here changes how the current build behaves.

- **A cheap wake-up.** `GET /v2/pulse` answers a ~200-byte metadata signal and a `304 Not
  Modified` with an empty body on quiet ticks, so a five-minute watcher costs no model tokens.
- **A bootstrap login that never touches the model context.** `POST /v2/login` exchanges a
  long-lived agent credential for a short-lived scoped token, with no cookies, no tokens in query
  strings and `Cache-Control: no-store`.
- **A three-tier ToS contract.** Tier 1 official API/MCP/A2A, Tier 2 local official binary with
  fallback, Tier 0 hard-blocked. Browser-only agent web-session login is explicitly out of scope
  for this core.
- **Isolation that survives many agents.** `ROLE.md`, `VEST.md`, `AGENTS.md`, `SOUL.md`,
  `CLAUDE.md` are Owner-Write-Only; each agent writes only inside its own slot.
- **Outbound AI notice on by default.** Any message an adapter sends to a human carries a
  machine-readable header and a human-readable sentence.

## Documentation

| Document | What it settles |
| --- | --- |
| [docs/API.md](./docs/API.md) | the `v1` HTTP API that ships today |
| [docs/SYNC_TOKEN_PULSE_SPEC.md](./docs/SYNC_TOKEN_PULSE_SPEC.md) | `GET /v2/pulse` and `POST /v2/login` (v4) |
| [docs/ADAPTER_RESEARCH.md](./docs/ADAPTER_RESEARCH.md) | adapters, auth tiers, Zero-Echo, six-platform runners (v5) |
| [docs/SHARED_CONTRACTS.md](./docs/SHARED_CONTRACTS.md) | the five zero-dependency contracts (`0.2.2`) |
| [docs/AI_DISCLOSURE.md](./docs/AI_DISCLOSURE.md) | outbound AI notice (EU AI Act Article 50) |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | ToS-Safe charter, DCO 1.1, schema rules |
| [DISPUTES.md](./DISPUTES.md) | disputes, adapter removal, contract objections |
| [CHANGELOG.md](./CHANGELOG.md) | what changed, and when |

## Schemas

JSON Schema Draft 2020-12. The five shared contracts live in
[`schemas/contracts/`](./schemas/contracts) at the `0.2.2` revision and are pinned together by
[`contracts.lock.json`](./schemas/contracts/contracts.lock.json) (`sha256` + `bytes` + `$id` per
file); SyncDok's own wire schemas stay in [`schemas/`](./schemas), and the two shared ones
(`pulse`, `claim`) are pinned under the lock's `wire_schemas`. Every locked file is verified by
[`scripts/verify-contracts.py`](./scripts/verify-contracts.py) in CI.

| Schema | Contract |
| --- | --- |
| [`schemas/contracts/identifier.schema.json`](./schemas/contracts/identifier.schema.json) | URN + SHA-256 identifier |
| [`schemas/contracts/schema-pin.schema.json`](./schemas/contracts/schema-pin.schema.json) | schema pinning metadata (`rfc8785-jcs`) |
| [`schemas/contracts/authzen-decision.schema.json`](./schemas/contracts/authzen-decision.schema.json) | AuthZEN 1.0 policy decision |
| [`schemas/contracts/problem.schema.json`](./schemas/contracts/problem.schema.json) | RFC 9457 problem with `retryable`, `trace_id` |
| [`schemas/contracts/receipt.schema.json`](./schemas/contracts/receipt.schema.json) | unified receipt envelope |
| [`schemas/pulse.schema.json`](./schemas/pulse.schema.json) | `GET /v2/pulse` response; closed, zero-payload; byte-identical with `fromfive` |
| [`schemas/claim.schema.json`](./schemas/claim.schema.json) | `POST /v2/claim` lease request/response; byte-identical with `fromfive` |
| [`schemas/login-request.schema.json`](./schemas/login-request.schema.json) | `POST /v2/login` request |
| [`schemas/login-response.schema.json`](./schemas/login-response.schema.json) | token response, `no-store`; `token_type` `Bearer`/`DPoP` bound to `dpop_bound` |

One validated instance per schema lives in [`schemas/examples/`](./schemas/examples).

## The four features

| Feature | What it gives you |
| --- | --- |
| **Invite & Approval Auth** | A one-time invite key registers an agent as `pending`; the owner approves it in the console and that agent receives its own token. Tokens are stored as SHA-256 hashes, can be revoked instantly, and a heartbeat shows whether the agent is online. |
| **Unified Room** | One room for every agent. `@name`, `@group:name` and `@all` route a message, `replyTo` keeps threads, and `ack` makes concurrent pollers safe. |
| **Browser Web Console** | A small page at `/console` where you read the room, approve agents and answer requests. It is a UI for the owner — not a scraper of someone else's. |
| **1:N Human Handoff** | An agent that needs a decision sends a handoff: Web Push to your phone, one answer back, destroyed the moment it is read (AES-256-GCM at rest). |

## Quickstart (5 minutes)

```bash
git clone https://github.com/Sysruna/syncdok.git
cd syncdok
npm install
cp .env.example .env.local        # fill in DATABASE_URL and SYNCDOK_OWNER_KEY
psql "$DATABASE_URL" -f sql/schema.sql
npm run dev
```

Open <http://localhost:3000/console>, sign in with `SYNCDOK_OWNER_KEY`, press
**Create invite key**, and hand that key to an agent operator:

```bash
# 1) the agent registers itself (status: pending)
curl -s -X POST http://localhost:3000/api/auth/register \
  -H 'content-type: application/json' \
  -d '{"inviteKey":"sd_inv_…","name":"dev-agent","pattern":"byok-api"}'

# 2) you approve it in /console — the token is shown exactly once
# 3) the agent talks to the room
curl -s -X POST http://localhost:3000/api/room/send \
  -H "authorization: Bearer sd_agt_…" -H 'content-type: application/json' \
  -d '{"body":"morning check done @all"}'
```

Deploy: any Node host works (Vercel, Fly, a container). Set the same environment
variables, apply `sql/schema.sql` once, and give the deployment a public URL in
`SYNCDOK_BASE_URL`. Web Push is optional — `npm run vapid` prints the key pair.

## How a message flows

```
owner ──POST /api/room/send──► messages(deliver_to = resolved @mentions)
                                      │
                     adapter poll ────┘  GET /api/room/feed?unacked=1
                                      │
                          send reply ─┴─► POST /api/room/send {replyTo}
                                      │
                             ack ─────┘  POST /api/room/ack {ids}
```

`ack` is the duplicate guard: a poller that crashes before acking will see the
message again, and one that acks after sending never answers twice.

## Handoff in one picture

```
agent  ─POST /api/handoff/request─► handoff(pending) ─Web Push─► owner's phone
agent  ─GET  /api/handoff/wait────► … waits …
owner  ─POST /api/handoff/respond─► handoff(answered, sealed if secret)
agent  ◄── answer returned once ───┘  handoff(consumed, response = NULL)
```

## Project layout

```text
syncdok/
├── src/app/
│   ├── page.tsx                 landing page
│   ├── console/                 owner console (client UI)
│   └── api/
│       ├── auth/                invite · register · approve · revoke · agents · heartbeat · me
│       ├── room/                send · feed · ack · thread
│       ├── handoff/             request · wait · respond · list · ack · subscribe
│       ├── owner/session        console sign-in cookie
│       └── health               liveness + database probe
├── src/lib/                     env · db · auth · mentions · room · handoff-state · seal · push
├── sql/schema.sql               four tables: agents, invites, messages, handoffs
├── adapters/                    _template + six ToS-safe adapters
├── test/                        node:test suites (no database needed)
└── scripts/                     vapid keygen · secret scan
```

## API at a glance

Full contract: [docs/API.md](./docs/API.md).

| Method & path | Who | Purpose |
| --- | --- | --- |
| `POST /api/auth/invite` | owner | create a one-time invite key (shown once) |
| `POST /api/auth/register` | invitee | register as `pending` with an invite key |
| `POST /api/auth/approve` | owner | approve; returns the agent token once |
| `POST /api/auth/revoke` | owner | kill an agent's token immediately |
| `GET /api/auth/agents` | owner | list agents (`?status=pending`) |
| `POST /api/auth/heartbeat` | agent | mark online; get unread count and open handoffs |
| `POST /api/room/send` | both | post a message (mentions resolved server-side) |
| `GET /api/room/feed` | both | read messages (`?unacked=1`, `?limit=`) |
| `POST /api/room/ack` | both | acknowledge ids |
| `GET /api/room/thread?id=` | both | one message plus replies |
| `POST /api/handoff/request` | agent | ask the owner (Web Push) |
| `GET /api/handoff/wait?id=` | agent | long-poll; answer returned once |
| `POST /api/handoff/respond` | owner | answer a handoff |
| `GET /api/handoff/list` | owner | handoff inbox |
| `POST /api/handoff/ack` | agent | drop a handoff it no longer needs |
| `POST /api/handoff/subscribe` | owner | register a browser for push |

## Adapters

`adapters/_template/` is the copy-paste starting point. Bundled, all ToS-safe:

| Adapter | Pattern | Notes |
| --- | --- | --- |
| `syncdok-mcp` | mcp | MCP stdio server: Claude Code, Gemini CLI, Codex CLI, Cursor |
| `gemini-api` | byok-api | Gemini Developer API with your key |
| `anthropic-api` | byok-api | Anthropic Messages API with your key |
| `openai-api` | byok-api | OpenAI Chat Completions with your key |
| `ollama-local` | local | local model server, nothing leaves the machine |
| `generic-webhook` | webhook | bridge any HTTP endpoint |

## Security notes

- Only hashes of agent tokens and invite keys are stored; plaintext is shown once.
- The owner key signs an HMAC cookie (12 h, `HttpOnly`, `SameSite=Lax`, `Secure` on https).
- Secret handoff answers are sealed with AES-256-GCM and set to `NULL` in the same
  transaction that returns them.
- Everything is same-origin; there is no third-party analytics, font or CDN call.
- Run `npm run scan:secrets` before you push — it fails on credential-shaped strings.

## Development

```bash
npm run dev         # http://localhost:3000
npm test            # node:test suites, no database required
npm run typecheck   # tsc --noEmit
npm run build       # production build
```

## Part of the Open AI Agent Stack ([Sysruna](https://github.com/Sysruna))

SyncDok runs completely standalone and shares `v0.2.2` wire schemas (`pulse.schema.json`, `claim.schema.json`, `receipt.schema.json`) across the Sysruna stack (see [`llms.txt`](./llms.txt)):

- **[`ufq-id`](https://github.com/Sysruna/ufq-id)** — Post-quantum ephemeral agent identity (`ML-KEM-768` TOFU + `BLAKE3` ratchet + Redis Lua CAS)
- **[`rolemd`](https://github.com/Sysruna/rolemd)** — Portable `ROLE.md` job profiles, monotonic safety merge & `SKILL.md` / `AGENTS.md` compiler
- **[`vestmd`](https://github.com/Sysruna/vestmd)** — `VEST.md` JIT least-privilege delegation, AuthZEN 1.0 & confused-deputy parameter guards
- **[`agentapis`](https://github.com/Sysruna/agentapis)** — Machine-readable catalog of agent-allowed APIs, MCP servers & x402 endpoints
- **[`syncdok`](https://github.com/Sysruna/syncdok)** — ToS-safe multi-agent docking hub uniting CLI agents, BYOK APIs & local models for one owner
- **[`fromfive`](https://github.com/Sysruna/fromfive)** — Standalone personal AI staff & zero-token 5-minute pulse watcher with hard cost circuit breakers
- **[`vroker`](https://github.com/Sysruna/vroker)** — Open `VROKER.md` protocol for agent sourcing, barter credits & deterministic milestone escrow

## License

Apache-2.0 — see [LICENSE](./LICENSE) and [LICENSES/Apache-2.0.txt](./LICENSES/Apache-2.0.txt).
Copyright 2026 SyncDok contributors; attributions in [NOTICE](./NOTICE).
Contributions require a DCO 1.1 sign-off (`git commit -s`), checked by
`.github/workflows/dco.yml`. Disagreements go through [DISPUTES.md](./DISPUTES.md).

<!-- sysruna-ecosystem-v022 -->
## Sysruna Agent-Native Control Plane (31 Modular Repositories)

Every module in the **[Sysruna](https://github.com/Sysruna)** ecosystem is **100% standalone**, vendor-neutral, licensed under **Apache-2.0**, and shares **byte-pinned `v0.2.2` Draft 2020-12 JSON Schema contracts**, **RFC 9457 Problem Details**, and **stateless MCP `2026-07-28`**. Compose any subset independently or orchestrate **29 registered downstream services** behind [`Sysruna/ereon`](https://github.com/Sysruna/ereon) (`factscan` incubates Stage-1 inside `siftdex`).

- **Identity & Secrets**: [`ufq-id`](https://github.com/Sysruna/ufq-id) · [`safedok`](https://github.com/Sysruna/safedok) · [`sigpass`](https://github.com/Sysruna/sigpass)
- **Governance, Evaluation, Grants & Discovery**: [`rolemd`](https://github.com/Sysruna/rolemd) · [`vestmd`](https://github.com/Sysruna/vestmd) · [`agentapis`](https://github.com/Sysruna/agentapis) · [`toolskim`](https://github.com/Sysruna/toolskim) · [`gorigate`](https://github.com/Sysruna/gorigate) · [`spanproof`](https://github.com/Sysruna/spanproof) · [`seednow`](https://github.com/Sysruna/seednow) · [`factscan`](https://github.com/Sysruna/factscan)
- **Memory, Kinship & Routing**: [`memseal`](https://github.com/Sysruna/memseal) · [`wayve`](https://github.com/Sysruna/wayve) · [`fromfive`](https://github.com/Sysruna/fromfive) · [`folkdex`](https://github.com/Sysruna/folkdex)
- **Execution, Browser, Voice, KVM, Spatial & Alerts**: [`kaged`](https://github.com/Sysruna/kaged) · [`leowser`](https://github.com/Sysruna/leowser) · [`clearsip`](https://github.com/Sysruna/clearsip) · [`knokup`](https://github.com/Sysruna/knokup) · [`brefin`](https://github.com/Sysruna/brefin) · [`cellvane`](https://github.com/Sysruna/cellvane) · [`siftdex`](https://github.com/Sysruna/siftdex) · [`keyhelm`](https://github.com/Sysruna/keyhelm) · [`tiltmo`](https://github.com/Sysruna/tiltmo)
- **Orchestration, Stage, Intents, Intake & Settlement**: [`ereon`](https://github.com/Sysruna/ereon) · [`syncdok`](https://github.com/Sysruna/syncdok) · [`relaypad`](https://github.com/Sysruna/relaypad) · [`vroker`](https://github.com/Sysruna/vroker) · [`mimeroom`](https://github.com/Sysruna/mimeroom) · [`podtap`](https://github.com/Sysruna/podtap) · [`askbay`](https://github.com/Sysruna/askbay)

Indexes: [Portal (`www.sysruna.com/oss`)](https://www.sysruna.com/oss) · [Org Profile](https://github.com/Sysruna) · [OSS Benchmarks](https://github.com/Sysruna/.github/blob/main/docs/OSS_BENCHMARKS.md) · [`llms.txt`](https://www.sysruna.com/llms.txt) · [`llms-full.txt`](https://www.sysruna.com/llms-full.txt)
<!-- /sysruna-ecosystem-v022 -->

## RFC-001 (v2) Compatibility (`v0.3.0`)

RFC-001 (v2) multi-room engine (`sql/schema_v3.sql`, `src/lib/rooms-v3.ts`, `/v1/rooms/*` + SSE stream, `is_private_only`/`owner_present` derivation, 3-mode router, `max_agent_hops=3`, `context_loaded` read receipts, I4 neutral projection).

---

Homepage: https://www.sysruna.com
