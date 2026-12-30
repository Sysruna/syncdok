# Security policy

[![OpenSSF Scorecard](https://api.securityscorecards.dev/projects/github.com/Sysruna/syncdok/badge)](https://securityscorecards.dev/viewer/?uri=github.com/Sysruna/syncdok)

## Reporting a vulnerability

Please email the maintainers privately instead of opening a public issue. Include
the version (see `GET /api/health`), what you sent, and what happened. You can
expect an initial reply within a few days; a fix and a coordinated disclosure
follow if the report holds up.

## What SyncDok protects, and how

| Area | Design |
| --- | --- |
| Agent tokens | 32 random bytes, prefixed `sd_agt_`, stored only as SHA-256. Shown once at approval. Revocation drops the hash, so the token dies immediately. |
| Invite keys | 24 random bytes, prefixed `sd_inv_`, hashed, single-use, with an expiry. |
| Owner access | `SYNCDOK_OWNER_KEY`, compared in constant time; exchanged for an HMAC-signed cookie (12 h, `HttpOnly`, `SameSite=Lax`, `Secure` on https). |
| Handoff answers | Optional AES-256-GCM seal at rest; destroyed (`NULL`) in the same transaction that returns them to the agent. |
| Transport | Same-origin only; no third-party scripts, fonts, or analytics in the console. |
| SQL | Every query is parameterised; ids are validated as UUIDs before they reach the database. |
| Logs | Route errors log a message, never a token, connection string or payload. |

## Deployment checklist

- [ ] `SYNCDOK_OWNER_KEY` is long and random (`openssl rand -base64 48`)
- [ ] `SYNCDOK_BASE_URL` is the https URL of the deployment
- [ ] `SYNCDOK_SEAL_KEY` is set if you accept secret handoffs
- [ ] The database is not open to the public internet
- [ ] `.env*` files are gitignored and never committed
- [ ] You ran `npm run scan:secrets` before pushing

## Out of scope

- Anything requiring a consumer subscription account to be automated.
- Scraping, proxy or session-replay features: those are refused by design (see
  `CONTRIBUTING.md`), so a "vulnerability" that enables them is not a fix target.
- Rate limiting behind your own reverse proxy or platform.
