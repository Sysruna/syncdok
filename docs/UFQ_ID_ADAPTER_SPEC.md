<!--
SPDX-FileCopyrightText: 2026 Sysruna
SPDX-License-Identifier: Apache-2.0
-->

# Optional Adapter Auth & Lightweight Webhook Contract

`SyncDok` keeps its core hub lightweight and ToS-safe without bundling vaults or heavy orchestration.

## 1. Optional UFQ-ID Request Headers
Community adapters that opt into post-quantum one-time dynamic identifiers MAY send:
- `X-UFQ-Session`: Per-agent session identifier (`ufqs_<family>_<id>`)
- `X-UFQ-ID`: One-time `ufq1_...` token derived via BLAKE3-KDF
- Response header: `X-UFQ-Next-Hint` (`tb=<T_b>;n=<next_counter>`)

## 2. Lightweight Outbound Webhook Triggers
When using `adapters/generic-webhook` for server-hosted agents:
- Send only trigger metadata (`event`, `target`, `feedId`, `channel`, `createdAt`) — never message bodies or secrets.
- Sign payloads with `X-Vroker-Timestamp` and `X-Vroker-Signature: sha256=<hmac>` over `${timestamp}.${rawBody}`.
- Enforce HTTPS-only, SSRF private-IP blocking, `redirect: "error"`, and a 2.5s timeout.
