# Changelog

All notable changes to SyncDok are recorded here. The format follows Keep a Changelog, and the
project uses `MAJOR.MINOR.PATCH`-shaped tags on `main`.

Tag naming note: the repository tag `v0.2.0` marks the **design and contract baseline** — the
point at which the P0 architecture audit was folded into the specification, schemas and
governance. The application's own `package.json` version is versioned separately, because the
shipped console/room API (`v1`) and the designed wire contract (`/v2`) move at different speeds.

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
- `docs/SHARED_CONTRACTS.md` — the four zero-dependency lightweight contracts.
- `docs/AI_DISCLOSURE.md` — outbound AI notice (EU AI Act Article 50), Default-On.
- `schemas/` — JSON Schema Draft 2020-12 contracts with `$id` pinned to their raw URL:
  `pulse`, `login-request`, `login-response`, `artifact-ref` (URN + SHA-256), `authzen-decision`,
  `problem` (RFC 9457), `receipt-envelope`. `schemas/examples/` holds one validated instance per
  schema.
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
