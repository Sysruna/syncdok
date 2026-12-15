# Shared lightweight contracts (`v0.2.2`)

SyncDok talks to adapters, agents and sibling projects that are written by different people in
different languages. To keep that possible without shipping a runtime SDK, the contracts are
**documents plus JSON Schemas** and nothing else: zero runtime dependency, zero generated client,
zero version lock-in.

Three rules make the set usable:

1. **A contract is a file you can fetch.** Every schema has a stable `$id`, and the repository
   keeps the bytes of each contract identical to the published standard. A consumer pins the
   schema by `$id` plus `sha256` and validates the document it received.
2. **A version is `MAJOR.MINOR.PATCH`.** `MAJOR` may remove or retype a member; `MINOR` only adds
   members or loosens a constraint; `PATCH` is a byte-level correction with no shape change. The
   contract set below is `0.2.2`.
3. **One set, one folder, one lock file.** All five contracts live in
   [`schemas/contracts/`](../schemas/contracts) and are pinned together by
   [`schemas/contracts/contracts.lock.json`](../schemas/contracts/contracts.lock.json). No
   contract is copied to a second path: a file name is never a second source of truth.

| File | Contract | `$id` |
| --- | --- | --- |
| [`identifier.schema.json`](../schemas/contracts/identifier.schema.json) | artifact identifier: RFC 8141 URN + SHA-256 digest | `https://schemas.sysruna.com/contracts/0.2.2/identifier.schema.json` |
| [`schema-pin.schema.json`](../schemas/contracts/schema-pin.schema.json) | schema pinning metadata for offline or mirrored verification | `…/0.2.2/schema-pin.schema.json` |
| [`authzen-decision.schema.json`](../schemas/contracts/authzen-decision.schema.json) | AuthZEN 1.0 policy decision (`HTTP 200` + `decision`) | `…/0.2.2/authzen-decision.schema.json` |
| [`problem.schema.json`](../schemas/contracts/problem.schema.json) | RFC 9457 problem details (`application/problem+json`) | `…/0.2.2/problem.schema.json` |
| [`receipt.schema.json`](../schemas/contracts/receipt.schema.json) | unified receipt envelope with JCS payload digest | `…/0.2.2/receipt.schema.json` |

`contracts.lock.json` is the pin: for every contract it records `sha256`, `bytes` and `$id`, and
under `wire_schemas` it records the wire schemas a repository ships besides the five contracts.
A consumer verifies a fetched file against the lock before parsing it.
[`../scripts/verify-contracts.py`](../scripts/verify-contracts.py) re-hashes the checkout against
the lock — `sha256`, bytes and `$id` — and
[`../.github/workflows/contracts.yml`](../.github/workflows/contracts.yml) runs it on every push.
SyncDok's own wire schemas are `schemas/pulse.schema.json`, `schemas/claim.schema.json`,
`schemas/login-request.schema.json` and `schemas/login-response.schema.json`; `pulse` and `claim`
are the two files shared byte-identically with `fromfive` (both are listed under `wire_schemas`),
so the zero-token watcher and the server cannot drift apart.

## Contract 1 — Identifier (`urn` + digest)

**Schema:** [`../schemas/contracts/identifier.schema.json`](../schemas/contracts/identifier.schema.json) ·
**example:** [`../schemas/examples/identifier.json`](../schemas/examples/identifier.json)

```json
{
  "urn": "urn:x-sysruna:tool:syncdok/generic-webhook@1.0.0",
  "digest": "sha256:459676f4e0407ae4822e6ffda324f0722d66b61765b78befc997ab434a8f80ba"
}
```

- `urn` follows RFC 8141 shape `urn:x-sysruna:<kind>:<namespace>/<name>@<semver>`. The `kind` a
  contract may use is a closed list — `contract`, `schema`, `policy`, `tool`, `receipt`, `event`,
  `role`, `overlay`, `api`, `catalog`, `task`, `agent`, `owner`, `adapter` — so a typo cannot
  invent a new namespace. A
  pre-release or build suffix (`@1.0.0-rc.1`, `@1.0.0+build.7`) is valid SemVer and is accepted.
- `digest` is `sha256:` over the exact bytes being referenced (a manifest, a policy file, a
  schema, a receipt). A consumer re-hashes and rejects on mismatch.
- `pinned_url` / `pinned_raw_url` are optional `https://` locations of the same artifact;
  `enforcement` says how a consumer treats a missing pin (`advisory`,
  `required_if_present`, `fail_closed`).
- Sealing a reference with its digest is what makes an external binding (an instruction file, a
  delegation policy, an allowed-API list) safe to trust later — the classic TOCTOU window closes.

## Contract 2 — Schema pinning

**Schema:** [`../schemas/contracts/schema-pin.schema.json`](../schemas/contracts/schema-pin.schema.json) ·
**example:** [`../schemas/examples/schema-pin.json`](../schemas/examples/schema-pin.json)

```json
{
  "schema_version": "2.0",
  "schema_urn": "urn:x-sysruna:schema:syncdok/pulse@2.0.0",
  "digest": "sha256:d5ddb7153169e757c83bcc213992c9ba6288bfed87e3e907051c6f170b56b593",
  "pinned_url": "https://schemas.sysruna.com/syncdok/2.0/pulse.schema.json",
  "canonicalization": "rfc8785-jcs"
}
```

- `schema_version` is `MAJOR.MINOR` of the pinned schema; `schema_urn` names it, `digest` seals
  the exact bytes, `pinned_url` says where to fetch them.
- `canonicalization` is `rfc8785-jcs` when a digest is taken over a JSON document, so two
  implementations hash the same bytes.
- This is how a deployment can verify a mirrored or offline copy without trusting the mirror: the
  pin travels with the consumer, not with the file.

## Contract 3 — Decisions and errors (AuthZEN 1.0 + RFC 9457 + RFC 6750)

An authorization decision and a transport failure are different things and must not look alike.

**Policy decision — AuthZEN 1.0**

**Schema:** [`../schemas/contracts/authzen-decision.schema.json`](../schemas/contracts/authzen-decision.schema.json) ·
**example:** [`../schemas/examples/authzen-decision.json`](../schemas/examples/authzen-decision.json)

```json
{
  "decision": false,
  "context": {
    "reason": "the owner instruction file is write-only for agents",
    "policy_urn": "urn:x-sysruna:policy:syncdok/owner-write-only@1.2.0",
    "policy_digest": "sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
  }
}
```

- Always `HTTP 200`; the decision lives in the body.
- `decision: false` is a *normal* answer. A caller must not retry it, log it as an outage, or
  turn it into a `5xx`.
- `context` carries `reason`, `policy_urn`, `policy_digest`, `step_up_required` and `trace_id`;
  it is open for additional members, but never carries a secret or a message body.

**System, authentication and transport failure — RFC 9457**

**Schema:** [`../schemas/contracts/problem.schema.json`](../schemas/contracts/problem.schema.json) ·
**example:** [`../schemas/examples/problem.json`](../schemas/examples/problem.json)

```json
{
  "type": "urn:x-sysruna:problem:syncdok/tos-blocked-auth-mode",
  "title": "Authentication mode is blocked by design",
  "status": 403,
  "detail": "Consumer session extraction is not an accepted adapter pattern.",
  "retryable": false,
  "trace_id": "01JF9Z8A3K7M2Q",
  "tos_tier": 0
}
```

- Media type `application/problem+json`; `type` is a stable URN (never a private host).
- Required: `type`, `title`, `status`, `retryable`. A client decides whether to retry from the
  body, not from the status code alone.
- RFC 9457 §3.2 extension members are allowed (`additionalProperties: true`). The ones this
  project sets are `detail`, `instance`, `trace_id`, `retry_after_sec`, `tos_tier` and
  `invalid_params[]`; `401` also carries `WWW-Authenticate: Bearer error="invalid_token"`
  (RFC 6750).

## Contract 4 — Receipt envelope

**Schema:** [`../schemas/contracts/receipt.schema.json`](../schemas/contracts/receipt.schema.json) ·
**example:** [`../schemas/examples/receipt.json`](../schemas/examples/receipt.json)

One envelope for "something happened" — a sync, a policy decision, an execution, a settlement, a
revocation closure — so an audit ledger, an OpenTelemetry backend or another project can ingest it
without a translator.

```json
{
  "receipt_version": "0.2.2",
  "receipt_id": "rcp_01JF9Z8B",
  "receipt_type": "decision",
  "issued_at": "2026-12-15T08:04:33Z",
  "actor_urn": "urn:x-sysruna:tool:syncdok/local-hub@2.0.0",
  "target_urn": "urn:x-sysruna:policy:syncdok/owner-write-only@1.2.0",
  "policy_urn": "urn:x-sysruna:policy:syncdok/owner-write-only@1.2.0",
  "outcome": "denied",
  "payload_digest": "sha256:4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a",
  "trace_id": "01JF9Z8A3K7M2Q"
}
```

- `receipt_type` is one of `execution`, `decision`, `settlement`, `sync`, `revocation`; a
  revocation closure is a first-class type rather than a `kind` with a special outcome.
- `outcome` is one of `ok`, `denied`, `failed`, `closed`, `partial`, `unknown`. `partial` and
  `unknown` exist so a settlement or a revocation that could not be fully confirmed is recorded
  as what it is instead of being rounded to success.
- `issued_at` is an RFC 3339 UTC timestamp with a `Z` suffix.
- `payload_digest` seals the payload that stayed behind (JCS canonicalised); `prev_receipt_digest`
  chains receipts when a deployment keeps a ledger; `span_id` links the receipt to a trace.
- Receipts stay metadata. They never carry a secret, a message body or personal data — the
  envelope has no field for it, deliberately.
