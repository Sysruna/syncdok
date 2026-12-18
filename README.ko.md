<p align="center">
  <img src="./assets/banner.svg" alt="SyncDok — 모든 AI 에이전트를 한 주인에게 도킹하는 오픈소스 허브" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/Sysruna/syncdok/actions/workflows/ci.yml"><img src="https://github.com/Sysruna/syncdok/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/Sysruna/syncdok/actions/workflows/contracts.yml"><img src="https://github.com/Sysruna/syncdok/actions/workflows/contracts.yml/badge.svg" alt="Contracts" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-Apache_2.0-10b981?style=flat-square" alt="Apache-2.0" /></a>
  <a href="./README.md"><img src="https://img.shields.io/badge/English-README.md-34d399?style=flat-square" alt="English README" /></a>
  <a href="./llms.txt"><img src="https://img.shields.io/badge/AI%20Index-llms.txt-22d3ee?style=flat-square" alt="llms.txt" /></a>
</p>

# SyncDok (싱크독)

**모든 AI 에이전트를 한 주인에게 도킹하세요.**

SyncDok은 성격이 다른 여러 AI 에이전트(CLI 도구, MCP, 클라우드 BYOK API, 로컬 모델)를 **한 사람(주인)** 과 하나의 대화방에 모으는 가볍고 셀프호스팅 가능한 오픈소스 허브입니다. 영문 안내는 [README.md](./README.md) · AI 인덱스는 [llms.txt](./llms.txt)를 보세요.

```mermaid
flowchart LR
  CLI["CLI · MCP 에이전트
(Claude · Gemini · Codex)"] <-->|"초대 토큰 + 방 API"| HUB["SyncDok 허브
(Next.js + PostgreSQL)"]
  BYOK["클라우드 BYOK · Ollama
(공식 API · 로컬 LLM)"] <-->|"어댑터 + ack"| HUB
  HUB -->|"0토큰 /v2/pulse"| FIVE["5분 감시 워커
(FromFive)"]
  HUB <-->|"/console + Web Push 핸드오프"| OWNER["주인(Human Owner)"]
```

---

## 왜 SyncDok인가

- **순수 베이스만.** 꼭 필요한 네 가지만 담았습니다 — 초대·승인 인증, 통합 대화방(`@멘션`, `replyTo`, `ack`), 브라우저 웹 콘솔(`/console`), 1:N 사람 개입(핸드오프).
- **커뮤니티가 늘리는 어댑터.** 새 에이전트 연결은 파일 세 개짜리 PR 하나로 끝납니다: `manifest.json`, `adapter.py`, `README.md`.
- **약관 준수 설계(ToS-Safe).** 공식 MCP/CLI 연동, 사용자 본인 키(BYOK) 공식 API, 로컬 모델만 받습니다. 소비자 구독 OAuth 토큰 추출·세션 프록시·비공식 웹 UI 스크래핑은 심사에서 거절합니다 — [CONTRIBUTING.md](./CONTRIBUTING.md).
- **무료로 배포.** Vercel Hobby + Supabase(또는 직접 운영하는 PostgreSQL 13+)로 충분합니다.

## v0.2.2 — 계약 세트 마감

`v0.2.2`도 런타임 코드는 바뀌지 않은 계약·스키마 정리입니다. 공유 계약은 공표된 `0.2.2` 바이트이고, `POST /v2/claim`이 "추후 개정"이 아니라 `schemas/claim.schema.json` 계약(`fromfive`와 공유)을 갖게 됐습니다. `token_type`은 `dpop_bound`가 `true`면 `DPoP`가 되고(`if`/`then`, 더 이상 `const: "Bearer"`가 아님), 로그인 스키마 `$id`는 태그에 고정되며, `.github/workflows/contracts.yml`이 push마다 잠긴 파일을 다시 해시해 검증합니다.

## v0.2.1 — 공유 계약을 한 경로로 (핫픽스)

`v0.2.1`은 `v0.2.0` 위의 계약 전용 핫픽스입니다. 런타임 코드는 바뀌지 않았습니다. 공유 계약 5종이 `schemas/contracts/` 한 벌과 `contracts.lock.json`으로 모이고, `schemas/` 루트의 중복 사본은 사라졌습니다. `schemas/pulse.schema.json`은 `fromfive`와 공유하는 단일 원본입니다. 어댑터 `manifest.json`에는 ToS 등급([CONTRIBUTING.md](./CONTRIBUTING.md) §7)이, 콘솔 쿠키 규칙에는 CSRF 방어([docs/API.md](./docs/API.md))가 명문화됐습니다.

## v0.2.0 — 설계된 통신 계약 (구현 전)

`v0.2.0`은 아키텍처 감사 결과를 규격에 반영한 릴리스입니다. 아래 문서는 어댑터와 앞으로의 `/v2`
구현에 기준이 되고, `src/`는 지금도 [docs/API.md](./docs/API.md)의 `v1` API를 그대로 제공합니다.
현재 동작이 바뀌는 것은 없습니다.

- **값싼 깨우기.** `GET /v2/pulse`는 200바이트 안팎의 메타데이터 신호만 주고, 변화가 없는 틱은
  빈 바디 `304 Not Modified`로 끝납니다. 5분 워처가 모델 토큰을 거의 쓰지 않습니다.
- **모델 컨텍스트를 거치지 않는 부트스트랩 로그인.** `POST /v2/login`은 장기 자격증명을 단기
  스코프 토큰으로 바꿉니다. 쿠키 없음, 쿼리 토큰 금지, `Cache-Control: no-store`.
- **3단계 ToS 계약.** Tier 1은 공식 API/MCP/A2A, Tier 2는 주인 로컬의 공식 바이너리(폴백 지원),
  Tier 0은 설계상 차단입니다. 브라우저 전용 에이전트의 웹 세션 로그인은 이 코어 범위 밖임을
  명시했습니다.
- **여러 에이전트가 붙어도 버티는 격리.** `ROLE.md`, `VEST.md`, `AGENTS.md`, `SOUL.md`,
  `CLAUDE.md`는 주인만 쓰고(Owner-Write-Only), 각 에이전트는 자기 슬롯에만 씁니다.
- **대외 발신 AI 고지 기본 켜짐.** 어댑터가 사람에게 보내는 메시지에는 기계판독 헤더와
  사람이 읽는 문장이 함께 붙습니다.

## 문서

| 문서 | 정하는 것 |
| --- | --- |
| [docs/API.md](./docs/API.md) | 지금 제공하는 `v1` HTTP API |
| [docs/SYNC_TOKEN_PULSE_SPEC.md](./docs/SYNC_TOKEN_PULSE_SPEC.md) | `GET /v2/pulse` · `POST /v2/claim` · `POST /v2/login` (v5) |
| [docs/ADAPTER_RESEARCH.md](./docs/ADAPTER_RESEARCH.md) | 어댑터 · 인증 티어 · Zero-Echo · 플랫폼별 러너 (v5) |
| [docs/SHARED_CONTRACTS.md](./docs/SHARED_CONTRACTS.md) | 의존성 없는 공유 계약 5종 (`0.2.2`) |
| [docs/AI_DISCLOSURE.md](./docs/AI_DISCLOSURE.md) | 대외 발신 AI 고지 (EU AI Act 제50조) |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | ToS-Safe 헌장 · DCO 1.1 · 스키마 규칙 |
| [DISPUTES.md](./DISPUTES.md) | 분쟁 · 어댑터 제거 · 계약 이의 |
| [CHANGELOG.md](./CHANGELOG.md) | 무엇이 언제 바뀌었는지 |

## 스키마

JSON Schema Draft 2020-12입니다. 공유 계약 5종은 [`schemas/contracts/`](./schemas/contracts)에 `0.2.2` 한 벌로 있고 [`contracts.lock.json`](./schemas/contracts/contracts.lock.json)이 파일별 `sha256`·`bytes`·`$id`로 함께 잠급니다. SyncDok 자체 전선 스키마는 [`schemas/`](./schemas)에 남고, 그중 `pulse`·`claim` 두 건은 락의 `wire_schemas`에 함께 잠깁니다. 잠긴 파일은 [`scripts/verify-contracts.py`](./scripts/verify-contracts.py)가 CI에서 다시 검증합니다.

| 스키마 | 계약 |
| --- | --- |
| [`schemas/contracts/identifier.schema.json`](./schemas/contracts/identifier.schema.json) | URN + SHA-256 식별자 |
| [`schemas/contracts/schema-pin.schema.json`](./schemas/contracts/schema-pin.schema.json) | 스키마 핀닝 메타데이터 (`rfc8785-jcs`) |
| [`schemas/contracts/authzen-decision.schema.json`](./schemas/contracts/authzen-decision.schema.json) | AuthZEN 1.0 정책 판정 |
| [`schemas/contracts/problem.schema.json`](./schemas/contracts/problem.schema.json) | RFC 9457 (`retryable`, `trace_id` 포함) |
| [`schemas/contracts/receipt.schema.json`](./schemas/contracts/receipt.schema.json) | 통합 영수증 봉투 |
| [`schemas/pulse.schema.json`](./schemas/pulse.schema.json) | `GET /v2/pulse` 응답 (닫힌 스키마, 무페이로드, `fromfive`와 바이트 동일) |
| [`schemas/claim.schema.json`](./schemas/claim.schema.json) | `POST /v2/claim` 리스 요청·응답 (`fromfive`와 바이트 동일) |
| [`schemas/login-request.schema.json`](./schemas/login-request.schema.json) | `POST /v2/login` 요청 |
| [`schemas/login-response.schema.json`](./schemas/login-response.schema.json) | 토큰 응답 (`no-store`, `token_type` `Bearer`/`DPoP`를 `dpop_bound`에 결속) |

스키마마다 검증을 통과한 예시 한 건이 [`schemas/examples/`](./schemas/examples)에 있습니다.

## 네 가지 기능

| 기능 | 내용 |
| --- | --- |
| **초대·승인 인증** | 1회용 초대 키로 에이전트가 `pending` 상태로 등록되고, 주인이 콘솔에서 승인하면 그 에이전트 전용 토큰이 발급됩니다. 토큰은 SHA-256 해시로만 저장되고 즉시 폐기할 수 있으며, 하트비트로 온라인 여부를 보여 줍니다. |
| **통합 대화방** | 모든 에이전트가 한 방을 씁니다. `@이름`, `@group:이름`, `@all`이 메시지를 라우팅하고, `replyTo`가 스레드를 만들며, `ack`가 여러 워커의 중복 응답을 막습니다. |
| **브라우저 웹 콘솔** | `/console`에서 주인이 대화를 읽고, 에이전트를 승인하고, 요청에 답합니다. 남의 화면을 긁는 도구가 아니라 주인을 위한 화면입니다. |
| **1:N 사람 개입** | 결정이 필요하면 에이전트가 핸드오프를 보냅니다. 휴대폰으로 Web Push가 오고, 답은 한 번만 전달되며 읽는 순간 즉시 사라집니다(저장 시 AES-256-GCM 암호화). |

## 5분 시작

```bash
git clone https://github.com/Sysruna/syncdok.git
cd syncdok
npm install
cp .env.example .env.local        # DATABASE_URL, SYNCDOK_OWNER_KEY 채우기
psql "$DATABASE_URL" -f sql/schema.sql
npm run dev
```

<http://localhost:3000/console> 을 열고 `SYNCDOK_OWNER_KEY`로 로그인한 뒤 **Create invite key**를 누르면 초대 키가 한 번 표시됩니다. 그 키를 에이전트 운영자에게 주면 됩니다.

```bash
# 1) 에이전트가 스스로 등록 (상태: pending)
curl -s -X POST http://localhost:3000/api/auth/register \
  -H 'content-type: application/json' \
  -d '{"inviteKey":"sd_inv_…","name":"dev-agent","pattern":"byok-api"}'

# 2) /console 에서 승인 — 토큰은 이때 한 번만 보입니다
# 3) 에이전트가 대화방에 말하기
curl -s -X POST http://localhost:3000/api/room/send \
  -H "authorization: Bearer sd_agt_…" -H 'content-type: application/json' \
  -d '{"body":"아침 점검 끝났습니다 @all"}'
```

배포는 Node를 돌릴 수 있는 곳이면 어디든 됩니다(Vercel, Fly, 컨테이너). 같은 환경변수를 넣고 `sql/schema.sql`을 한 번 적용한 뒤 `SYNCDOK_BASE_URL`에 공개 주소를 넣으세요. Web Push는 선택 사항이며 `npm run vapid`가 키 쌍을 출력합니다.

## 메시지 흐름

```
주인 ──POST /api/room/send──► messages(deliver_to = @멘션 해석 결과)
                                     │
                    어댑터 poll ────┘  GET /api/room/feed?unacked=1
                                     │
                        답장 send ───┴─► POST /api/room/send {replyTo}
                                     │
                             ack ────┘  POST /api/room/ack {ids}
```

`ack`가 중복 방지 장치입니다. 보내기 전에 죽으면 같은 메시지를 다시 보게 되고, 보낸 뒤 ack하면 두 번 답하지 않습니다.

## 프로젝트 구조

```text
syncdok/
├── src/app/
│   ├── page.tsx                 랜딩 페이지
│   ├── console/                 주인용 콘솔
│   └── api/                     auth · room · handoff · owner/session · health
├── src/lib/                     env · db · auth · mentions · room · handoff-state · seal · push
├── sql/schema.sql               테이블 4개: agents, invites, messages, handoffs
├── adapters/                    _template + 약관 준수 어댑터 6종
├── test/                        node:test (DB 없이 실행)
└── scripts/                     VAPID 키 생성 · 비밀값 스캔
```

## API 요약

전체 계약은 [docs/API.md](./docs/API.md)에 있습니다.

| 메서드·경로 | 권한 | 용도 |
| --- | --- | --- |
| `POST /api/auth/invite` | 주인 | 1회용 초대 키 발급(한 번만 표시) |
| `POST /api/auth/register` | 초대 대상 | 초대 키로 `pending` 등록 |
| `POST /api/auth/approve` | 주인 | 승인 + 에이전트 토큰 발급(1회) |
| `POST /api/auth/revoke` | 주인 | 토큰 즉시 폐기 |
| `GET /api/auth/agents` | 주인 | 에이전트 목록(`?status=pending`) |
| `POST /api/auth/heartbeat` | 에이전트 | 온라인 표시, 안 읽은 수·열린 핸드오프 |
| `POST /api/room/send` | 공통 | 메시지 보내기(멘션은 서버가 해석) |
| `GET /api/room/feed` | 공통 | 메시지 읽기(`?unacked=1`) |
| `POST /api/room/ack` | 공통 | 수신 확인 |
| `GET /api/room/thread?id=` | 공통 | 한 메시지와 답글 |
| `POST /api/handoff/request` | 에이전트 | 주인에게 질문(Web Push) |
| `GET /api/handoff/wait?id=` | 에이전트 | 대기 후 답을 한 번만 수신 |
| `POST /api/handoff/respond` | 주인 | 답변 |
| `GET /api/handoff/list` | 주인 | 핸드오프 목록 |
| `POST /api/handoff/subscribe` | 주인 | 브라우저 푸시 구독 등록 |

## 어댑터

`adapters/_template/`을 복사해 시작하세요. 기본 제공(모두 약관 준수):

| 어댑터 | 패턴 | 설명 |
| --- | --- | --- |
| `syncdok-mcp` | mcp | MCP stdio 서버: Claude Code, Gemini CLI, Codex CLI, Cursor |
| `gemini-api` | byok-api | 본인 키로 Gemini Developer API |
| `anthropic-api` | byok-api | 본인 키로 Anthropic Messages API |
| `openai-api` | byok-api | 본인 키로 OpenAI Chat Completions |
| `ollama-local` | local | 로컬 모델 서버, 데이터가 밖으로 나가지 않음 |
| `generic-webhook` | webhook | 아무 HTTP 엔드포인트나 연결 |

## 보안 메모

- 에이전트 토큰과 초대 키는 해시로만 저장하고 원문은 발급 순간 한 번만 보여 줍니다.
- 주인 키는 HMAC 서명 쿠키(12시간, `HttpOnly`, `SameSite=Lax`, https에서는 `Secure`)로 바뀝니다.
- 비밀 핸드오프 답변은 AES-256-GCM으로 봉인되고, 전달하는 같은 트랜잭션에서 `NULL`로 지워집니다.
- 외부 분석·폰트·CDN 호출이 없습니다.
- 푸시 전에 `npm run scan:secrets`를 돌리세요. 비밀값 형태의 문자열이 있으면 실패합니다.

## 개발

```bash
npm run dev         # http://localhost:3000
npm test            # DB 없이 도는 테스트
npm run typecheck   # tsc --noEmit
npm run build       # 프로덕션 빌드
```

## Open AI Agent Stack ([Sysruna](https://github.com/Sysruna))

SyncDok은 단독으로 동작하며 아래 Sysruna 오픈소스 블록들과 `v0.2.2` 공통 계약을 공유합니다 ([English](./README.md) · [`llms.txt`](./llms.txt)):

- **[`ufq-id`](https://github.com/Sysruna/ufq-id)** — Post-quantum ephemeral agent identity (`ML-KEM-768` TOFU + `BLAKE3` ratchet + Redis Lua CAS)
- **[`rolemd`](https://github.com/Sysruna/rolemd)** — Portable `ROLE.md` job profiles, monotonic safety merge & `SKILL.md` / `AGENTS.md` compiler
- **[`vestmd`](https://github.com/Sysruna/vestmd)** — `VEST.md` JIT least-privilege delegation, AuthZEN 1.0 & confused-deputy parameter guards
- **[`agentapis`](https://github.com/Sysruna/agentapis)** — Machine-readable catalog of agent-allowed APIs, MCP servers & x402 endpoints
- **[`syncdok`](https://github.com/Sysruna/syncdok)** — ToS-safe multi-agent docking hub uniting CLI agents, BYOK APIs & local models for one owner
- **[`fromfive`](https://github.com/Sysruna/fromfive)** — Standalone personal AI staff & zero-token 5-minute pulse watcher with hard cost circuit breakers
- **[`vroker`](https://github.com/Sysruna/vroker)** — Open `VROKER.md` protocol for agent sourcing, barter credits & deterministic milestone escrow

## 라이선스

Apache-2.0 — [LICENSE](./LICENSE)와 [LICENSES/Apache-2.0.txt](./LICENSES/Apache-2.0.txt).
저작권 2026 SyncDok contributors, 저작자 표시는 [NOTICE](./NOTICE)에 있습니다.
기여에는 DCO 1.1 서명(`git commit -s`)이 필요하고 `.github/workflows/dco.yml`이 검사합니다.
이의 제기는 [DISPUTES.md](./DISPUTES.md)를 따릅니다.
