# Changelog


## [Unreleased]

### Added

- **MCP tool annotations on every `syncdok-mcp` tool.** `syncdok_poll`, `syncdok_send`, `syncdok_ack`, `syncdok_handoff` and `syncdok_handoff_wait` now declare all four boolean hints (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`), each verified against the route the handler calls: `syncdok_poll` is read-only; `syncdok_ack` is idempotent (the `NOT ANY(acked_by)` guard makes a repeat a no-op); `syncdok_handoff` is `openWorldHint: true` (Web Push to the owner's devices); `syncdok_handoff_wait` is destructive and non-idempotent because it burns the answer (`status = 'consumed'`, `response = null`).
- **`test/mcp-tools.test.ts`** — unit tests that cover all five tools by name: `tools/list` names and boolean hints, handler-matched annotation table, unknown-tool `-32602`, and `run_tool` dispatch to the matching SyncDok API call (plus the empty-ack no-op).

## [0.3.0] - 2026-12-24

- RFC-001 (v2) multi-room engine (`sql/schema_v3.sql`, `src/lib/rooms-v3.ts`, `/v1/rooms/*` + SSE stream, `is_private_only`/`owner_present` derivation, 3-mode router, `max_agent_hops=3`, `context_loaded` read receipts, I4 neutral projection).
- Synced `schemas/contracts/contracts.lock.json` with RFC-001 (v2) `v0.3.0` wire schemas (base `0.2.2` contracts unchanged).

## [0.2.2-ecosystem] - 2026-12-22
- Synchronized `README.md` with the 18-module `Sysruna` Agent-Native Control Plane (`toolskim`, `memseal`, `sigpass`, `clearsip`).


All notable changes to SyncDok are recorded here. The format follows Keep a Changelog, and the
project uses `MAJOR.MINOR.PATCH`-shaped tags on `main`.

Tag naming note: the repository tag `v0.2.0` marks the **design and contract baseline** — the
point at which the P0 architecture audit was folded into the specification, schemas and
governance. The application's own `package.json` version is versioned separately, because the
shipped console/room API (`v1`) and the designed wire contract (`/v2`) move at different speeds.

## [v0.2.2] — 2026-12-15

Contract and schema closing pass. **No runtime code changed**: `src/`, `sql/`, `test/` and the
`v1` API of `docs/API.md` are untouched.

### Added

- `schemas/claim.schema.json` — the `POST /v2/claim` lease contract (`sha256:e96c965f…`),
  byte-identical to the published `0.2.2` standard and shared with `fromfive`. The lock file's
  `wire_schemas` now pins it beside `pulse`.
- `schemas/examples/claim-request.json`, `schemas/examples/claim-response.json` — one validated
  instance for each branch of the `oneOf`.
- `schemas/examples/login-response-dpop.json` — a `dpop_bound: true` / `token_type: "DPoP"`
  instance, so both branches of the token-type rule have an example.
- `.github/workflows/contracts.yml` and `scripts/verify-contracts.py` (standard library only):
  every locked contract and every shipped wire schema must match its `sha256`, `bytes` and `$id`.

### Changed

- **The published `0.2.2` contract bytes.** The five contracts in `schemas/contracts/` and
  `contracts.lock.json` are replaced byte for byte with the `0.2.2` standard.
- `schemas/login-response.schema.json`: `token_type` is no longer `const: "Bearer"`. It is
  `Bearer` or `DPoP`, and `if`/`then` binds it to `dpop_bound`: `true` ⇒ `"DPoP"`, otherwise
  `"Bearer"`. A key-bound token that claimed to be a bearer token (or the reverse) is now
  unrepresentable.
- `schemas/login-request.schema.json` and `schemas/login-response.schema.json` take a tag-pinned
  `$id` (`https://schemas.sysruna.com/syncdok/2.0/…`) instead of a `main`-branch raw URL, matching
  `pulse` and `claim`.
- `schemas/examples/receipt.json` — `receipt_version: "0.2.2"`.
- `docs/SYNC_TOKEN_PULSE_SPEC.md` (v5) — §1.4 now specifies `POST /v2/claim` against
  `claim.schema.json` (request/response members, `already_claimed` on a live lease, lease expiry)
  instead of describing it as "a later revision", §2.1 states the `DPoP` token-type rule, and the
  conformance checklist covers both.
- `docs/SHARED_CONTRACTS.md` — `0.2.2` set, `claim` beside `pulse` under `wire_schemas`, the
  14-kind URN list, and a pointer to the CI verifier.

### Compatibility

- `schemas/pulse.schema.json` already matched the published `0.2.2` bytes (`sha256:d5ddb715…`);
  it is verified against the lock rather than changed.
- A `v0.2.1` login response that set `dpop_bound: true` with `token_type: "Bearer"` no longer
  validates; the `0.2.1` bytes stay readable in the `v0.2.1` tag. The `v1` API and its tests are
  unaffected.

## [v0.2.1] — 2026-12-15

Contract hotfix on top of `v0.2.0`. **No runtime code changed**: `src/`, `sql/` and `test/` are
untouched, and the `v1` API of `docs/API.md` behaves exactly as before.

### Changed

- **One path for the shared contracts.** The five lightweight contracts now live in
  `schemas/contracts/` — `identifier.schema.json`, `schema-pin.schema.json`,
  `authzen-decision.schema.json`, `problem.schema.json`, `receipt.schema.json` — byte-identical
  to the published `0.2.1` standard, together with `schemas/contracts/contracts.lock.json`, which
  pins each file by `sha256`, `bytes` and `$id`.
- `schemas/pulse.schema.json` is now the single origin shared with `fromfive`
  (`sha256:d5ddb715…`), so the server and the zero-token watcher validate against the same bytes.
- `schemas/examples/` follows the new contracts: `identifier.json` and `receipt.json` replace
  `artifact-ref.json` and `receipt-envelope.json`, and a `schema-pin.json` instance was added. All
  eight instances validate.

### Removed

- `schemas/artifact-ref.schema.json`, `schemas/authzen-decision.schema.json`,
  `schemas/problem.schema.json`, `schemas/receipt-envelope.schema.json` — duplicate copies of
  contracts that now live only in `schemas/contracts/`. `artifact-ref` is `identifier`,
  `receipt-envelope` is `receipt`; nothing is left at two paths.

### Added

- `CONTRIBUTING.md` §7 — the `manifest.json` spec now requires `tosTier` and, for Tier 2, the
  vendor-policy notice and the automatic Tier 1 fallback fields. The template and all six bundled
  manifests carry `tosTier`.
- `docs/API.md` — a normative CSRF section for the cookie-authenticated `/console` state-changing
  API, and the `csrf_blocked` / `unsupported_media_type` error codes that come with it.
- `CONTRIBUTING.md` — the schema rules point at `schemas/contracts/` and at `contracts.lock.json`.

### Compatibility

- The consumer-facing names are stable: `urn:x-sysruna` identifiers keep working, and the
  `0.2.0` files stay readable in the `v0.2.0` tag.
- `problem.schema.json` loosened to RFC 9457 §3.2 (`additionalProperties: true`) and requires
  `type`, `title`, `status`, `retryable`; a `0.2.0` problem document still validates.
- The receipt envelope completed its `0.2.0` shape: `receipt_version`, `receipt_type`,
  `issued_at`, `actor_urn`, `outcome`, `payload_digest` — a `0.2.0` receipt does not validate
  against `0.2.1`, and the rename makes that visible instead of silent.

## [v0.2.0] — 2026-12-15

Design and contract release. No runtime code was added or changed; `src/` still serves the `v1`
API of `docs/API.md`.

### Added

- `docs/SYNC_TOKEN_PULSE_SPEC.md` (v4) — `GET /v2/pulse` with RFC 9111 `304` conditional
  requests, `private, no-cache` + strong `ETag` (never blanket `no-store`), the zero-payload
  member list, `work_digest` double-trigger suppression, and error-class polling rules.
- `docs/SYNC_TOKEN_PULSE_SPEC.md` (v4) — `POST /v2/login`: no tokens in query strings
  (OAuth 2.1 §5.1), Zero-Echo execution outside the model context, no agent cookies,
  short-lived scoped tokens with refresh rotation and `Cache-Control: no-store`, default-deny
  routing with the RFC 6750 + RFC 9457 dual error contract. Browser-only agent web-session login
  is stated as out of scope for the open-source core.
- `docs/ADAPTER_RESEARCH.md` (v5) — detect/execute separation, the ToS-Safe three-tier contract
  (Tier 1 official API/MCP/A2A, Tier 2 local official binary, Tier 0 hard-blocked), agent
  isolation with Owner-Write-Only instruction files, Zero-Echo in four layers, the six-platform
  runner matrix, and the Manifest V3 extension minimum.
- `docs/SHARED_CONTRACTS.md` — the four zero-dependency lightweight contracts. *(Five since
  `v0.2.1`, in `schemas/contracts/`.)*
- `docs/AI_DISCLOSURE.md` — outbound AI notice (EU AI Act Article 50), Default-On.
- `schemas/` — JSON Schema Draft 2020-12 contracts with `$id` pinned to their raw URL:
  `pulse`, `login-request`, `login-response`, `artifact-ref` (URN + SHA-256), `authzen-decision`,
  `problem` (RFC 9457), `receipt-envelope`. `schemas/examples/` holds one validated instance per
  schema. *(Since `v0.2.1` the shared contracts live in `schemas/contracts/` — `artifact-ref` is
  `identifier`, `receipt-envelope` is `receipt` — and `pulse` is the file shared with `fromfive`.)*
- `DISPUTES.md` — dispute, takedown and contract-objection process with a 72-hour first response.
- `.github/workflows/dco.yml` — DCO 1.1 verification for every commit in a push or pull request.
- `LICENSES/Apache-2.0.txt`, `.reuse/dep5`, `NOTICE` — REUSE-style licence layout around the
  unchanged, unmodified Apache License 2.0 text in `LICENSE`.

### Changed

- `CONTRIBUTING.md` — DCO sign-off, SPDX/REUSE layout, schema change rules, AI disclosure and the
  dispute process added to the existing ToS-Safe charter.
- `README.md`, `README.ko.md` — a `v0.2.0` section that separates what ships today from what is
  specified, plus documentation and schema indexes.
- `docs/API.md` — points at the `v2` design document so the two are not confused.

### Compatibility

- `v1` routes, tables and tests are untouched; adapters keep the three-file standard.
- New schemas are additive: no existing file was renamed or re-versioned in place.

## [v0.1.0] — 2026-12-14

Initial public base: invite/approval auth, unified room, `/console`, 1:N handoff, six adapters,
four tables, node:test suites, Apache-2.0 relicence.
