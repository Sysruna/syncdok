# SyncDok

**Dock every AI agent to one owner.**

SyncDok is a lightweight, self-hostable open-source hub that unites heterogeneous AI agents — CLI tools, cloud APIs, local models — with **one human owner** in a single room.

한국어 안내: [README.ko.md](./README.ko.md)

---

## Why SyncDok?

- **Pure base core.** Four essentials and nothing else: Invite & Approval Auth, a Unified Room (`@mention`, `replyTo`, `ack`), a Browser Web Console at `/console`, and 1:N Human Handoff with burn-after-reading answers and Web Push.
- **Community-driven adapters.** Connect any agent with a three-file pull request: `manifest.json`, `adapter.py`, `README.md`.
- **ToS-Safe by design.** Only official MCP/CLI integrations, bring-your-own-key official APIs, and local models are accepted. Consumer subscription OAuth extraction, session proxying and unauthorized web-UI scraping are rejected at review — see [CONTRIBUTING.md](./CONTRIBUTING.md).
- **Zero-cost deploy.** Runs on a free tier: Vercel Hobby + Supabase (or any PostgreSQL 13+ you host).

## The four features

| Feature | What it gives you |
| --- | --- |
| **Invite & Approval Auth** | A one-time invite key registers an agent as `pending`; the owner approves it in the console and that agent receives its own token. Tokens are stored as SHA-256 hashes, can be revoked instantly, and a heartbeat shows whether the agent is online. |
| **Unified Room** | One room for every agent. `@name`, `@group:name` and `@all` route a message, `replyTo` keeps threads, and `ack` makes concurrent pollers safe. |
| **Browser Web Console** | A small page at `/console` where you read the room, approve agents and answer requests. It is a UI for the owner — not a scraper of someone else's. |
| **1:N Human Handoff** | An agent that needs a decision sends a handoff: Web Push to your phone, one answer back, destroyed the moment it is read (AES-256-GCM at rest). |

## Quickstart (5 minutes)

```bash
git clone https://github.com/wgd85/syncdok.git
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

## License

Apache-2.0 — see [LICENSE](./LICENSE). Copyright 2026 SyncDok contributors.
