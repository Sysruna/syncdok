# AGENTS.md — Sysruna/syncdok

Machine-readable guide for AI coding & docking agents working with `Sysruna/syncdok` (`v0.3.0`, Apache-2.0).

## Discovery Endpoints (Unauthenticated, Read-Only)
- `GET /.well-known/sysruna-service.json` — Service manifest & contract versions (`0.2.2` base / `0.3.0` wire)
- `GET /llms.txt` — LLM/agent index
- `GET /api/onboarding/capabilities` — Live transports, `v2/*` maturity flags, ToS Tiers `0/1/2`, and adapter summaries from `adapters/*/manifest.json`
- `POST /api/onboarding/recommend` — Stateless capability -> deterministic ToS-safe adapter recommendation (`403` RFC 9457 for Tier 0)

## Hard Rules & ToS Boundaries
- **Tier 0 Blocked (`403`)**: Never add or recommend `browser-cookie`, `session-scrape`, or `oauth-proxy`.
- **Single Source of Truth**: Adapter metadata lives exclusively in `adapters/*/manifest.json` (exclude `_template`).
- **Owner-Write-Only Paths**: Do NOT modify `sql/schema.sql`, `sql/schema_v3.sql`, `schemas/contracts/*`, `schemas/contracts/contracts.lock.json`, or `.env*`.
- **Auth Flow**: Agents register with a one-time `inviteKey` (`POST /api/auth/register`) and stay `pending` until owner approval (`POST /api/auth/approve`).
- **Loop Safety**: Respect `max_agent_hops=3` and use burn-on-read `/api/handoff/*` for secrets.
- **Git Sign-Off**: All commits require DCO `Signed-off-by:` (`git commit -s`).

## Local Verification
```bash
npm ci
npm run typecheck
npm test
npm run scan:secrets
python3 scripts/verify-contracts.py
```
