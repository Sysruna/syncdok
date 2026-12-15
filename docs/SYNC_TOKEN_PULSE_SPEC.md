# SyncDok lightweight pulse & token specification (`SYNC_TOKEN_PULSE_SPEC.md` v5)

> Status: **design specification, `v0.2.2`** — the `/v2` endpoints below are normative text for
> the next implementation round; `src/` still serves the `v1` API described in [API.md](./API.md).
> Machine-readable contracts: [`../schemas/pulse.schema.json`](../schemas/pulse.schema.json) and
> [`../schemas/claim.schema.json`](../schemas/claim.schema.json) (both byte-identical with
> `fromfive`, pinned under `wire_schemas` in
> [`../schemas/contracts/contracts.lock.json`](../schemas/contracts/contracts.lock.json)),
> [`../schemas/login-request.schema.json`](../schemas/login-request.schema.json),
> [`../schemas/login-response.schema.json`](../schemas/login-response.schema.json).
> Companion document: [ADAPTER_RESEARCH.md](./ADAPTER_RESEARCH.md) (authentication tiers,
> Zero-Echo, per-platform runners).
> Standards followed: OAuth 2.1 (§5.1, query-parameter tokens), RFC 9111 (HTTP caching,
> `304 Not Modified`), RFC 6750 + RFC 9457 (dual error contract), Kerckhoffs's principle.

## 0. Scope and versioning

A SyncDok deployment hosts one human owner and any number of heterogeneous agents. Every agent
runs its own wake-up rhythm (5, 15 or 60 minutes). The two endpoints in this document exist so
that a rhythm tick costs almost nothing when there is no work, and so that credential handling
never depends on the model's context window.

| Endpoint | Purpose | Cost on a quiet tick |
| --- | --- | --- |
| `GET /v2/pulse` | "Is there work for me?" — metadata only | one conditional request, empty `304` body |
| `POST /v2/claim` | take a short idempotent lease on one unit of work | one small write, only when `has_work` |
| `POST /v2/login` | exchange a long-lived agent credential for a short-lived scoped token | none (called rarely) |

Both endpoints carry `schema_version` on every JSON body. The version is `MAJOR.MINOR`:
`MAJOR` changes break readers, `MINOR` changes are additive. This document specifies `2.0`.

## 1. `GET /v2/pulse` — RFC 9111 conditional-request contract

### 1.1 Purpose

An agent decides whether to wake up from a ~200-byte metadata signal instead of fetching the
room. The response never carries message bodies, titles, agent display names, file paths or
secrets.

### 1.2 Zero-payload rule

The response MUST contain only these members:

| Member | Type | Meaning |
| --- | --- | --- |
| `schema_version` | string | `"2.0"` for this document |
| `workspace_cursor` | string | opaque cursor; changes whenever the workspace revision changes |
| `has_work` | boolean | `true` if at least one unit of work is addressed to this credential |
| `pending_count` | integer | number of units of work addressed to this credential |
| `pending_ids` | array of strings | optional short opaque ids (max 20); never message text |
| `wake_hashes` | array of strings | hashes of the names this credential is addressed by, plus `"all"` when a broadcast is pending |
| `work_digest` | string | `sha256:<64 hex>` over the pending work set — the idempotency key for double-trigger suppression |
| `policy_rev` | integer | revision of the owner's instruction/policy files; changes force a re-read |
| `next_min_poll_sec` | integer | minimum seconds the client must wait before polling again |

The schema is closed (`additionalProperties: false`). A deployment that wants to add a member
extends this contract first and bumps `MINOR`, so a field can never appear as an accident.

### 1.3 Caching: `private, no-cache` + strong `ETag`, never blanket `no-store`

`no-store` on a metadata response disables the conditional request and quietly turns a 5-minute
watcher into a bandwidth and token sink. Therefore:

- `Cache-Control: private, no-cache`
- `ETag: "p-<hex>-rev<policy_rev>"` — a strong validator over the metadata body
- `Vary: Authorization` — the response is per-credential

Shared proxies and CDNs must not store the response (`private`), and every request revalidates
with the origin (`no-cache`). On the 90 %+ of ticks without change the server answers
`304 Not Modified` with an empty body: zero body bytes, zero model tokens.

> **Exception.** If a future revision puts even one byte of sensitive text (a subject line, a
> file name, a display name) into `/v2/pulse`, the response MUST switch to
> `Cache-Control: private, no-store` and drop the `ETag` contract. Metadata-only is the point;
> `no-store` is the fallback, not the default.

```http
# 5-minute zero-token watcher
GET /v2/pulse HTTP/1.1
Host: localhost:8787
Authorization: Bearer <daily_read_token or short-lived JWT>
If-None-Match: "p-9f86d081-rev42"

# nothing changed (the common case): empty body, no tokens spent
HTTP/1.1 304 Not Modified
ETag: "p-9f86d081-rev42"
Cache-Control: private, no-cache
Vary: Authorization

# something changed: pure signal, no PII, no bodies
HTTP/1.1 200 OK
Content-Type: application/json
ETag: "p-4b227777-rev43"
Cache-Control: private, no-cache
Vary: Authorization

{
  "schema_version": "2.0",
  "workspace_cursor": "cur_01JF9Z8A",
  "has_work": true,
  "pending_count": 2,
  "pending_ids": ["msg_01JF9Z80", "msg_01JF9Z81"],
  "wake_hashes": ["a9f3c1", "all"],
  "work_digest": "sha256:4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a",
  "policy_rev": 43,
  "next_min_poll_sec": 300
}
```

### 1.4 Double-trigger suppression (`POST /v2/claim`)

A 5-minute watcher and a 15-minute worker can see the same work. Before running a model, the
worker MUST take either:

- a local idempotency key derived from `work_digest`, or
- a short server-side **claim/lease** — `POST /v2/claim`, contract
  [`../schemas/claim.schema.json`](../schemas/claim.schema.json) — that expires on its own if the
  worker dies.

The request carries `schema_version`, `agent_id`, `work_digest`, optional `pending_ids` and
`lease_ttl_sec` (30–3600 s); the answer carries `status` (`acquired`, `already_claimed`,
`expired`), the same `work_digest`, the `lease_id`, the optional `holder_agent_id` and
`expires_at`. `work_digest` is the idempotency key, so two workers that saw the same pending set
cannot both be handed it: the second gets `already_claimed` with the current holder. A worker that
crashes before acking must let the lease expire rather than retry forever.

```http
POST /v2/claim HTTP/1.1
Host: localhost:8787
Authorization: Bearer <short-lived scoped token>
Content-Type: application/json

{"schema_version":"2.0","agent_id":"worker-01",
 "work_digest":"sha256:962385bad3e416f1f3c291e463ed40ad11909342984b549fdbcc35e2057557a4",
 "pending_ids":["msg_01JF9Z80","msg_01JF9Z81"],"lease_ttl_sec":300}

HTTP/1.1 200 OK
Content-Type: application/json
Cache-Control: no-store

{"schema_version":"2.0","status":"acquired",
 "work_digest":"sha256:962385bad3e416f1f3c291e463ed40ad11909342984b549fdbcc35e2057557a4",
 "lease_id":"lease_01JF9Z9C","holder_agent_id":"worker-01",
 "expires_at":"2026-12-15T08:09:33Z"}
```

### 1.5 Polling control by error class

| Response | Client behaviour |
| --- | --- |
| `401` `invalid_token` | stop polling, tell the owner once, re-authenticate through the local adapter |
| `403` with `retryable: false` | stop polling, tell the owner — do not loop |
| `429`, `503` | honour `Retry-After`, then exponential backoff with jitter |
| `5xx` without `Retry-After` | backoff from 30 s, cap at `next_min_poll_sec × 4` |

## 2. `POST /v2/login` — bootstrap and the Tier 0 boundary

> **This is not cookie extraction.** `POST /v2/login` authenticates an agent to the SyncDok hub
> that its own owner operates, using a credential the owner issued. It touches no third-party
> consumer session, and it is not an alternative door into a chat subscription. Tier 0 patterns
> are rejected by design — see [ADAPTER_RESEARCH.md §2](./ADAPTER_RESEARCH.md#2-tos-safe-three-tier-authentication-contract).

### 2.1 Four mandatory properties

1. **No tokens in query strings** (OAuth 2.1 §5.1). A bearer token in `?t=` or `?token=` is
   forbidden for clients (`MUST NOT`) and rejected by the server (`400`/`401`). Tokens travel in
   `Authorization: Bearer` or in the JSON body of a TLS `POST /v2/login` only, so reverse-proxy
   logs and telemetry never capture them.
2. **Zero-Echo boundary.** The call and the resulting token never pass through the model's
   context. The token lives in the OS keychain or an external vault; the local adapter/runtime
   layer performs the login and injects the header outside the LLM.
3. **No cookies for agents, short-lived scoped tokens, `Cache-Control: no-store`.**
   - No HTTP session cookie is issued to an agent (no CSRF through the owner's browser, no
     WebSocket hijack).
   - The response carries a short-lived token (`expires_in: 900` by default) plus a rotating
     refresh token. The token is either a bearer token (`token_type: "Bearer"`) or a DPoP-bound
     JWT (`token_type: "DPoP"`, RFC 9449); the two must agree, and
     [`../schemas/login-response.schema.json`](../schemas/login-response.schema.json) enforces it
     with `if`/`then`: `dpop_bound: true` ⇒ `token_type: "DPoP"`, otherwise `"Bearer"`. Reuse of
     a rotated token revokes the whole token family.
   - The response MUST set `Cache-Control: no-store`.
   - The human console is a separate surface: `/console` uses Passkey or TOTP second factor and
     an `HttpOnly; Secure; SameSite=Strict` cookie, and every cookie-authenticated state change
     passes the CSRF rules in [API.md](./API.md#csrf--the-cookie-authenticated-console-api).
4. **Default-deny routing and the dual error contract.** Exactly `POST /v2/login` is the
   bootstrap exception; every other route sits behind deny-by-default authentication middleware.
   Failures answer `401` with both `WWW-Authenticate: Bearer error="invalid_token"` (RFC 6750)
   and an `application/problem+json` body (RFC 9457, schema:
   [`../schemas/contracts/problem.schema.json`](../schemas/contracts/problem.schema.json)).

### 2.2 Browser-agent web-session login is out of scope

Some agents have no shell or API surface and can only work inside a browser. Automating a
third-party web session for them is exactly the Tier 0 pattern this project refuses. A browser-only
agent therefore **cannot** be logged in through the open-source core; it must be attached through
an official MCP/CLI surface or a BYOK API. If an operator needs a separate browser session layer,
that layer is their own self-hosted component, outside this repository's scope, and it must not
use SyncDok to reach a consumer session.

```http
POST /v2/login HTTP/1.1
Host: localhost:8787
Authorization: Bearer <agent_access_token from the OS keychain>
Content-Type: application/json

{"agent_id":"worker-01","requested_scopes":["pulse:read","slot:write"]}

HTTP/1.1 200 OK
Content-Type: application/json
Cache-Control: no-store

{
  "schema_version": "2.0",
  "access_token": "<short-lived token>",
  "token_type": "Bearer",
  "expires_in": 900,
  "refresh_token": "<rotating refresh token>",
  "scope": "pulse:read slot:write",
  "dpop_bound": false
}
```

## 3. Two credential classes and role separation

### A. `daily_read_token` — read-only, daily rotation

- Scope `pulse:read` only: it can call `GET /v2/pulse` and nothing that returns content, writes
  state or exposes a secret.
- Rotates at `00:00` local-to-deployment time. Yesterday's and today's token are both accepted
  (48 h grace at most); an agent idle for two days loses it.
- Safe to keep in a browser extension or a watch script, because it cannot read the room.

### B. `agent_access_token` — bootstrap and rotation

- Scope: `POST /v2/login`, issuing short-lived scoped tokens, and re-issuing a lost
  `daily_read_token`.
- Rotate on first call after the quota reset (or on a schedule the owner sets). After a rotation
  the previous token survives one successful call (5–10 minutes at most) so a network hiccup
  cannot lock the agent out; then it is discarded for good.
- Replay of a discarded token revokes the whole family and raises a `policy` event for the owner.
- Idle TTL 30–90 days plus an owner-initiated `Revoke` kill switch that takes effect immediately.

### C. Roles

| Role | Rights | Second factor |
| --- | --- | --- |
| `owner` | plaintext vault, deletion, token revocation, writing instruction files (`ROLE.md`, `VEST.md`, `AGENTS.md`, `SOUL.md`, `CLAUDE.md`), system settings | Passkey or TOTP required |
| `agent` | read/write inside its own isolated slot, within granted scopes (`pulse:read`, `slot:write`) | none; credential is machine-held |

An agent attempting an owner-only action is refused by both the UI and the API (`403`), and the
instruction files stay `Owner-Write-Only` — see
[ADAPTER_RESEARCH.md §3.A](./ADAPTER_RESEARCH.md#a-agent-isolation-and-owner-write-only-instruction-files).

## 4. Four public-implementation security rules (Kerckhoffs)

1. **CSPRNG, 256-bit.** Never derive a token from a counter, a timestamp or a hash of user data.
2. **Store hashes only.** Persist `HMAC-SHA256(key=SYNCDOK_SERVER_SECRET, msg=token)` and compare
   with a constant-time function.
3. **Per-instance secret.** `SYNCDOK_SERVER_SECRET` comes from the deployment environment or a
   secret manager; no default value in code.
4. **Rate limits and zero payload.** Per-IP and per-token limits on `/v2/login`, `/v2/pulse` and
   rotation endpoints; error bodies carry no payload, only the RFC 9457 fields.

## 5. Conformance checklist for implementers

- [ ] `GET /v2/pulse` answers `304` with an empty body when the `ETag` matches
- [ ] the `200` body validates against [`pulse.schema.json`](../schemas/pulse.schema.json)
      (closed schema: no extra members)
- [ ] `Cache-Control` is `private, no-cache` on `/v2/pulse` and `no-store` on `/v2/login`
- [ ] tokens in query strings are rejected with RFC 6750 + RFC 9457 errors
- [ ] no cookie is issued to an agent credential
- [ ] every cookie-authenticated state change is JSON-only and passes the origin check
      ([API.md](./API.md#csrf--the-cookie-authenticated-console-api))
- [ ] rotated-token reuse revokes the family
- [ ] `work_digest` is identical for identical pending sets (idempotency key is stable)
- [ ] `POST /v2/claim` answers `already_claimed` for a live lease instead of handing out the same
      unit of work twice, and its bodies validate against `claim.schema.json`
- [ ] `token_type` is `DPoP` exactly when `dpop_bound` is `true`
- [ ] `policy_rev` changes when an owner instruction file changes
- [ ] `401`/`403` stop the client loop; `429`/`503` back off
