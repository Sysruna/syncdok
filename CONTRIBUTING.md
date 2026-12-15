# Contributing to SyncDok

Thanks for being here. SyncDok exists so that one person can keep many different
AI agents in one room without bending anyone's terms of service. Two things make
that work: a small, strict core, and adapters that the community adds.

## The ToS-Safe charter (the rule everything else follows)

Every adapter PR is reviewed against this charter. It is not advisory.

1. **No consumer subscription OAuth extraction or proxying.** Do not read,
   refresh, wrap, replay or forward OAuth tokens, cookies or browser sessions
   belonging to a consumer subscription plan (chat products, coding seats,
   personal accounts). SyncDok must never become a way to use a subscription
   through an unofficial door.
2. **No unauthorized web-UI scraping.** No headless browsers, no DOM surgery, no
   reverse-engineered internal endpoints to drive a provider's website. If a
   provider does not publish an API or MCP surface for what you want, the answer
   is "not yet" — ask the provider, do not wrap the site.
3. **Only these four integration patterns.**
   - `mcp` — an MCP server or CLI tool attached to an **official** client
     (Claude Code, Gemini CLI, Codex CLI, Cursor, …), used unmodified.
   - `byok-api` — the provider's official API with a key the user created on
     their own account (bring your own key).
   - `local` — a local inference server the user runs (Ollama, vLLM, llama.cpp).
   - `webhook` — a plain REST/webhook integration with a service the user owns.
4. **Three files, one adapter.** `manifest.json`, `adapter.py` (or `.ts`/`.sh`)
   implementing `poll` → `send` → `ack`, and `README.md` with a setup that takes
   three minutes. `tosCompliance` flags in the manifest must be `true` and must
   be true in fact — a false flag is a permanent ban from the adapter folder.

If a PR cannot pass these four lines, it is closed with an explanation. That is
the whole point of the project: an agent hub nobody has to be nervous about.

## Commit sign-off (DCO 1.1)

Every commit must carry a Developer Certificate of Origin 1.1 sign-off that matches its author:

```
git commit -s -m "feat: add <agent> adapter"
# Signed-off-by: Your Name <you@example.com>
```

The `.github/workflows/dco.yml` workflow fails a push or pull request when a commit has no
sign-off, or when the signed-off email differs from the commit author's email. Sign-off is a
statement that you have the right to submit the contribution under Apache-2.0 — it is not a
copyright assignment.

## Licence layout

- `LICENSE` and `LICENSES/Apache-2.0.txt` hold the unmodified Apache License 2.0 text.
- `NOTICE` carries the project notice and third-party attributions.
- Source files carry `SPDX-License-Identifier: Apache-2.0`; files that cannot hold a header
  (JSON, Markdown tables, generated files) are covered by `.reuse/dep5`.
- A dependency you add keeps its own licence. Prefer one that is compatible with Apache-2.0, and
  say in the pull request which licence it uses.

## Schemas and contracts

Schemas in `schemas/` are the wire and integration contracts shared with adapters and other
projects. The five shared lightweight contracts live in `schemas/contracts/` and are pinned by
`schemas/contracts/contracts.lock.json`; SyncDok's own wire schemas (`pulse`, `claim`,
`login-request`, `login-response`) live in `schemas/`, and `scripts/verify-contracts.py` checks
every locked file (`sha256`, bytes, `$id`) in CI. They follow [docs/SHARED_CONTRACTS.md](./docs/SHARED_CONTRACTS.md):

- JSON Schema Draft 2020-12, `$id` stable and the bytes identical to the published standard, so
  `contracts.lock.json` verifies with `sha256`;
- a `schema_version` on every instance document;
- additive changes only, shipped as a `MINOR` bump;
- a breaking change goes into a new file name with a new `MAJOR` — never an in-place redefinition
  of a published schema, and never a second copy of the same contract under another path;
- a schema change without a corresponding `CHANGELOG.md` entry, a refreshed
  `contracts.lock.json` for that file, and a validating `schemas/examples/` instance is not merged.

## Outbound AI disclosure

Any adapter that sends content to a person outside the hub must attach the notice described in
[docs/AI_DISCLOSURE.md](./docs/AI_DISCLOSURE.md): the machine-readable headers and the
human-readable sentence, on by default.

## Disagreements

If you believe a bundled adapter breaks a provider's terms, a schema change broke your consumer,
or a licence attribution is wrong, follow [DISPUTES.md](./DISPUTES.md) — an issue, not a
patch-around. First response is within 72 hours.

## Adding an adapter

```bash
cp -r adapters/_template adapters/<your-agent>
$EDITOR adapters/<your-agent>/manifest.json   # name, pattern, requires, capabilities
$EDITOR adapters/<your-agent>/adapter.py      # implement generate()/forward()
$EDITOR adapters/<your-agent>/README.md       # 3-minute setup, env vars, limits
npm test                                      # manifest + standard are checked
```

`manifest.json` fields:

| Field | Meaning |
| --- | --- |
| `name` | directory name, lowercase, `[a-z0-9-]` |
| `displayName` | human label shown in docs |
| `description` | one sentence: what the agent does |
| `pattern` | `mcp` \| `byok-api` \| `local` \| `webhook` |
| `tosTier` | `1` or `2` — the ToS-Safe tier the adapter runs in ([ADAPTER_RESEARCH.md](./docs/ADAPTER_RESEARCH.md) §2). Tier 0 is not representable: a manifest with `tosTier: 0` is rejected. Required from `v0.2.1`. |
| `tosTier2` | Tier 2 only: the vendor-policy warning and the Tier 1 fallback (see below) |
| `runtime` | `python3` (or `node`, `bash` if you implement the same actions) |
| `capabilities` | must include `poll`, `send`, `ack` |
| `requires` | environment variables the user must provide (names only) |
| `tosCompliance` | `noConsumerOAuthProxy`, `noWebScraping`, `officialApiOrMcpOnly` — all `true` |
| `docs` | `./README.md` |

**Tier 2 adapters (`tosTier: 2`)** run an unmodified official CLI the owner installed on their own
machine — the one tier whose surface is not contractual, because a vendor may change its policy
without notice. The manifest must therefore carry both the warning and the way out:

```json
{
  "tosTier": 2,
  "tosTier2": {
    "binary": "claude",
    "vendorPolicyNotice": true,
    "policyUrl": "https://www.anthropic.com/legal/commercial-terms",
    "fallbackPattern": "byok-api",
    "fallbackRequires": ["ANTHROPIC_API_KEY"],
    "fallbackOn": ["binary_missing", "policy_refused", "owner_disabled"]
  }
}
```

| `tosTier2` field | Meaning |
| --- | --- |
| `binary` | the executable the adapter invokes, unmodified; nothing is downloaded or patched |
| `vendorPolicyNotice` | must be `true`: the console and the logs state that vendor policy is not guaranteed. A `false` value fails review the same way a false `tosCompliance` flag does |
| `policyUrl` | public URL of the vendor's own terms or policy page the notice points at |
| `fallbackPattern` | the Tier 1 pattern used when Tier 2 cannot run — normally `byok-api` |
| `fallbackRequires` | the key names the fallback needs (names only, never values) |
| `fallbackOn` | the conditions that switch to the fallback: `binary_missing`, `policy_refused`, `owner_disabled`, `subscription_quota` |

When policy changes under a Tier 2 adapter, the adapter must fall back rather than guess: the
warning is shown before first use, the fallback path is declared in the manifest, and a
multi-user remote sharing of one owner's Tier 2 subscription is never offered. A Tier 1 adapter
writes `"tosTier": 1` and no `tosTier2` block.

## Changing the core

The core is deliberately small. A core PR is accepted when it:

- keeps the four tables (`agents`, `invites`, `messages`, `handoffs`) and does not
  add a domain feature (vaults, locks, briefings, task boards, analytics boards);
- keeps every route authenticated by either an agent token or the owner key;
- stores no plaintext secret: tokens and invite keys are hashed, secret handoff
  answers are sealed and burned;
- ships tests that run without a database (`npm test`) and keeps
  `npm run typecheck` and `npm run build` green;
- updates `docs/API.md` and both READMEs when a contract changes.

## Style

- TypeScript strict, no `any` in `src/`.
- Small pure functions in `src/lib/` — parsing, state machines, sealing — with a
  test next to them. Routes stay thin.
- Comments explain *why*; the code says what.
- Commit messages: `feat:`, `fix:`, `docs:`, `test:`, `chore:` — imperative mood.

## Pull request checklist

- [ ] `npm test`, `npm run typecheck`, `npm run build` pass locally
- [ ] `npm run scan:secrets` reports nothing
- [ ] Every commit carries a DCO 1.1 `Signed-off-by:` matching the author (`git commit -s`)
- [ ] No personal domains, internal hostnames, IPs, ports, account names or keys
- [ ] New adapter follows the three-file standard, the charter and the AI disclosure rule
- [ ] `manifest.json` declares `tosTier`, and a Tier 2 adapter also declares `tosTier2` (vendor notice + Tier 1 fallback)
- [ ] Schema changes keep `$id` stable, bump `schema_version` correctly, and refresh
      `schemas/contracts/contracts.lock.json` when a contract file changed
- [ ] Docs updated (README, README.ko.md, docs/API.md when the API changed, CHANGELOG.md always)

## Reporting a security issue

Please do not open a public issue for a vulnerability. See [SECURITY.md](./SECURITY.md).

## License

By submitting a pull request, you agree that your contribution is licensed under the Apache-2.0 License and that your commits carry the DCO 1.1 sign-off above.
