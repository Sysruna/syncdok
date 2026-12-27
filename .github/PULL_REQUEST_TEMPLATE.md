<!--
Sysruna/syncdok pull request template.
Fill in each section and tick the boxes that apply. Delete the HTML comments before submitting.
-->

## Summary

<!-- What does this PR change and why? One concern per PR. Link the related issue or discussion. -->

## Checklist

- [ ] All commits are signed off for DCO 1.1 (`git commit -s`, `Signed-off-by:` matching the commit author email)
- [ ] New or changed adapter: `adapters/<name>/manifest.json` has `name` equal to the directory name, `pattern` set to `mcp` / `byok-api` / `local` / `webhook`, `capabilities` including `poll`, `send`, `ack`, and every `tosCompliance` flag `true`
- [ ] New or changed adapter: `adapters/<name>/adapter.py` (or `.ts` / `.sh`) implements `poll` → `send` → `ack` using only the provider's official API, an official MCP/CLI client, or a local model server (no consumer-subscription OAuth extraction, no session or cookie proxying, no web-UI scraping)
- [ ] New or changed adapter: `adapters/<name>/README.md` is a three-minute setup guide (environment variables, limits, behaviour)
- [ ] Outbound content carries the AI disclosure from `docs/AI_DISCLOSURE.md` (default-on)
- [ ] `npm test` passes locally (manifest, adapter standard, schema, and room checks)
- [ ] Schemas or shared contracts changed: `contracts.lock.json`, `schemas/examples/`, and `CHANGELOG.md` are updated in the same PR

## AI Disclosure & Human Verification Attestation

- [ ] AI tools were used to draft this PR (leave unchecked if fully human-written)
- [ ] **Human Verification Attestation**: I checked the provider's current published terms of service and this PR's `tosTier` / `tosCompliance` claims against the primary source on the date recorded in the PR, and a human has independently verified the result.
