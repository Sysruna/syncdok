# Shared lightweight contracts (`v0.2.0`)

SyncDok talks to adapters, agents and sibling projects that are written by different people in
different languages. To keep that possible without shipping a runtime SDK, the contracts are
**documents plus JSON Schemas** and nothing else: zero runtime dependency, zero generated client,
zero version lock-in.

Two rules make the set usable:

1. **A contract is a file you can fetch.** Every schema is published at a raw URL and its `$id`
   is exactly that URL. A consumer pins the schema by URL and validates the document it received.
2. **A version is `MAJOR.MINOR`.** `MAJOR` may remove or retype a member; `MINOR` only adds
   members or loosens a constraint. Every instance document carries `schema_version`, so a
   consumer never has to guess which revision it is holding.

## Contract 1 — Artifact reference (`urn` + `sha256`)

**Schema:** [`../schemas/artifact-ref.schema.json`](../schemas/artifact-ref.schema.json)

```json
{
  "schema_version": "0.2",
  "urn": "urn:x-sysruna:adapter:syncdok/generic-webhook@1.0.0",
  "sha256": "sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
}
```

- `urn` follows RFC 8141 shape `urn:x-sysruna:<kind>:<namespace>/<name>@<semver>`.
- `sha256` is the digest of the exact bytes being referenced (a manifest, a policy file, a
  schema, a receipt). A consumer re-hashes and rejects on mismatch.
- Sealing a reference with its digest is what makes an external binding (an instruction file, a
  delegation policy, an allowed-API list) safe to trust later — the classic TOCTOU window closes.

## Contract 2 — Schema version and pinned raw URL

**Schemas:** every file in [`../schemas/`](../schemas) is JSON Schema **Draft 2020-12**.

| Rule | Detail |
| --- | --- |
| `$schema` | `https://json-schema.org/draft/2020-12/schema` |
| `$id` | the file's raw URL, e.g. `https://raw.githubusercontent.com/wgd85/syncdok/main/schemas/pulse.schema.json` |
| `schema_version` | required on every instance; `"0.2"` for this revision |
| Unknown members | closed (`additionalProperties: false`) where the contract is a signal that must not leak payload; open where extension is expected |
| Change process | `MAJOR` bump for a breaking change, `MINOR` for an addition, `DISPUTES.md` for a contested change |

A schema is never renamed in place: a breaking change creates `name.v0.N.schema.json` so old
consumers keep validating against the revision they pinned.

## Contract 3 — Decisions and errors (AuthZEN 1.0 + RFC 9457 + RFC 6750)

An authorization decision and a transport failure are different things and must not look alike.

**Policy decision — AuthZEN 1.0**

```json
{ "decision": false, "context": { "policy_ref": "urn:x-sysruna:policy:syncdok/owner-write-only@1.2.0" } }
```

- Always `HTTP 200`; the decision lives in the body.
- `decision: false` is a *normal* answer. A caller must not retry it, log it as an outage, or
  turn it into a `5xx`. Schema: [`../schemas/authzen-decision.schema.json`](../schemas/authzen-decision.schema.json).

**System, authentication and transport failure — RFC 9457**

```json
{
  "type": "urn:x-sysruna:problem:syncdok/tos-blocked-auth-mode",
  "title": "Authentication mode is blocked by design",
  "status": 403,
  "detail": "Consumer session extraction is not an accepted adapter pattern.",
  "retryable": false,
  "trace_id": "01JF9Z8A3K7M2Q"
}
```

- Media type `application/problem+json`; `type` is a stable URN (never a private domain).
- `retryable` and `trace_id` are project extensions and required: a client decides whether to
  retry from the body, not from the status code alone.
- `401` also carries `WWW-Authenticate: Bearer error="invalid_token"` (RFC 6750).
- Schema: [`../schemas/problem.schema.json`](../schemas/problem.schema.json).

## Contract 4 — Shared receipt envelope

**Schema:** [`../schemas/receipt-envelope.schema.json`](../schemas/receipt-envelope.schema.json)

One minimal envelope for "something happened" events — a sync, a block, a policy decision, a
settlement step — so an audit ledger, an OpenTelemetry backend or another project can ingest it
without a translator.

```json
{
  "schema_version": "0.2",
  "receipt_id": "rcp_01JF9Z8B",
  "kind": "policy_decision",
  "occurred_at": "2026-12-15T08:04:33Z",
  "issuer": { "urn": "urn:x-sysruna:hub:syncdok/local@2.0.0" },
  "subject": {
    "schema_version": "0.2",
    "urn": "urn:x-sysruna:agent:syncdok/worker-01@1.0.0",
    "sha256": "sha256:4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a"
  },
  "outcome": "denied",
  "prev_receipt_sha256": "sha256:c9f0d2b1a9e3c0b7f2a6e8d1c4b7a0f3e6d9c2b5a8f1e4d7c0b3a6f9e2d5c8b1",
  "payload": { "policy_ref": "urn:x-sysruna:policy:syncdok/owner-write-only@1.2.0" }
}
```

- `kind` is an open string; the values this revision defines are `sync`, `policy_decision`,
  `execution`, `block`, `handoff`.
- `outcome` is one of `allowed`, `denied`, `blocked`, `noop`, `error`.
- `prev_receipt_sha256` chains receipts when a deployment keeps a ledger; it is optional because
  a single receipt is still useful on its own.
- Receipts stay metadata. They never carry a secret, a message body or personal data — the
  envelope has no field for it, deliberately.
