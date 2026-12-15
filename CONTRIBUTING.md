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
| `runtime` | `python3` (or `node`, `bash` if you implement the same actions) |
| `capabilities` | must include `poll`, `send`, `ack` |
| `requires` | environment variables the user must provide (names only) |
| `tosCompliance` | `noConsumerOAuthProxy`, `noWebScraping`, `officialApiOrMcpOnly` — all `true` |
| `docs` | `./README.md` |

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
- [ ] No personal domains, internal hostnames, IPs, ports, account names or keys
- [ ] New adapter follows the three-file standard and the charter
- [ ] Docs updated (README, README.ko.md, docs/API.md when the API changed)

## Reporting a security issue

Please do not open a public issue for a vulnerability. See [SECURITY.md](./SECURITY.md).

## License

By submitting a pull request, you agree that your contribution is licensed under the Apache-2.0 License.
