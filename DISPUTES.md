# Disputes, takedowns and change objections

SyncDok is a small project with a strict charter. Things will still be contested: an adapter that
someone believes breaks a provider's terms, a schema change that breaks a downstream consumer, a
licence or attribution complaint, a security report that needs coordinated timing. This document
says where to raise it, what happens next, and what the timelines are.

## Where to raise it

| Kind of dispute | Where | Do not |
| --- | --- | --- |
| A bundled adapter looks ToS-unsafe | open an issue titled `dispute: adapter <name> — <reason>` | do not open a PR that "fixes" it by patching around the charter |
| A schema or contract change broke your consumer | open an issue titled `dispute: contract <schema> <version>` | do not fork the schema under the same name |
| Licence, attribution or copyright complaint | open an issue titled `legal: <subject>`, or use the private channel in [SECURITY.md](./SECURITY.md) | do not paste personal data of a third party into an issue |
| Vulnerability | [SECURITY.md](./SECURITY.md) — private channel only | do not open a public issue |
| Conduct | [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) | — |

## What happens, and when

1. **Within 72 hours** a maintainer acknowledges the dispute in the thread and states whether it
   is accepted, refused, or needs more information.
2. **If accepted**, the remedy is one of: revert the change, pin the affected artifact to its
   last good revision, remove the adapter from `adapters/`, or publish a corrected schema under a
   new `MAJOR` file name. The remedy is recorded in the issue and in `CHANGELOG.md`.
3. **If refused**, the reason is written in the thread, with a pointer to the charter line the
   decision rests on. A refused dispute can be reopened with new evidence.
4. **If it is a ToS or security matter**, action may be taken immediately, before the thread is
   public: an adapter can be removed in one commit and the thread opened afterwards.

## Removing a bundled adapter

Removal is not a punishment of the contributor; it is the charter holding. An adapter is removed
when:

- it uses a Tier 0 pattern (consumer OAuth extraction, session proxying, web-UI scraping), or
- it declares `tosCompliance: true` in its manifest while doing otherwise, or
- the provider's published terms change so that the adapter's pattern is no longer allowed.

A removed adapter may come back once it is reworked onto a Tier 1 surface (official API, official
MCP server, official A2A endpoint).

## Contract objections

Schema and contract changes follow [SHARED_CONTRACTS.md](./docs/SHARED_CONTRACTS.md):

- an additive change ships in a `MINOR` revision and is announced in `CHANGELOG.md`;
- a breaking change ships under a new file name with a new `MAJOR` and a stated migration note;
- a consumer that pinned a schema `$id` (or a raw URL) is never broken in place. If it was, that is a bug and the
  dispute is accepted by default.

## What this document is not

It is not a legal forum and it is not a court. It is the record of how this project decides, so
that a decision can be read, quoted and appealed rather than guessed. Nothing here creates a
warranty; the licence's disclaimer stands.
