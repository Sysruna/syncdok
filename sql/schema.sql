-- ═══════════════════════════════════════════════════════════════════════════
-- SyncDok v1 — core schema (PostgreSQL 13+)
--
-- Four tables, nothing else:
--   agents    one row per registered agent, plus one reserved row for the owner
--   invites   one-time invite keys (hashed) that gate registration
--   messages  the unified room (mentions, reply threads, ack bookkeeping)
--   handoffs  1:N human handoff requests and their burn-after-reading answers
--
-- Apply with:  psql "$DATABASE_URL" -f sql/schema.sql
-- The script is idempotent; it never drops existing data.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── invites ────────────────────────────────────────────────────────────────
-- A key is shown once at creation and stored only as a SHA-256 hash.
create table if not exists invites (
  id          uuid primary key default gen_random_uuid(),
  key_hash    text        not null unique,
  key_prefix  text        not null default '',
  label       text        not null default '',
  status      text        not null default 'open'
              check (status in ('open', 'used', 'revoked')),
  used_by     uuid,
  used_at     timestamptz,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);

create index if not exists invites_status_idx on invites (status, expires_at);

-- ── agents ─────────────────────────────────────────────────────────────────
-- `kind = 'owner'` marks the single human owner row (name = 'owner').
-- Agent tokens are stored as SHA-256 hashes; the plaintext exists only once,
-- in the approval response.
create table if not exists agents (
  id          uuid primary key default gen_random_uuid(),
  kind        text        not null default 'agent'
              check (kind in ('agent', 'owner')),
  name        text        not null,
  description text        not null default '',
  adapter     text        not null default '',
  pattern     text        not null default 'webhook'
              check (pattern in ('mcp', 'byok-api', 'local', 'webhook')),
  status      text        not null default 'pending'
              check (status in ('pending', 'active', 'revoked')),
  token_hash  text,
  token_prefix text       not null default '',
  invite_id   uuid        references invites (id) on delete set null,
  -- Web Push subscriptions of this principal's devices (owner-only in v1).
  push_subscriptions jsonb not null default '[]'::jsonb,
  last_seen_at timestamptz,
  created_at  timestamptz not null default now(),
  approved_at timestamptz,
  revoked_at  timestamptz
);

create unique index if not exists agents_name_lower_uniq on agents (lower(name));
create unique index if not exists agents_token_hash_uniq
  on agents (token_hash) where token_hash is not null;
create unique index if not exists agents_owner_singleton on agents (kind)
  where kind = 'owner';
create index if not exists agents_status_idx on agents (status, last_seen_at desc);

alter table invites
  drop constraint if exists invites_used_by_fkey;
alter table invites
  add constraint invites_used_by_fkey
  foreign key (used_by) references agents (id) on delete set null;

-- ── messages ───────────────────────────────────────────────────────────────
-- One table for the whole room. `deliver_to` is resolved at send time from
-- @mentions / @group / @all, so a poller never has to re-parse history.
-- `acked_by` keeps duplicate replies away when several pollers run at once.
create table if not exists messages (
  id          uuid primary key default gen_random_uuid(),
  author_kind text        not null check (author_kind in ('agent', 'owner')),
  author_id   uuid        references agents (id) on delete set null,
  author_name text        not null,
  kind        text        not null default 'chat'
              check (kind in ('chat', 'update', 'question', 'note')),
  body        text        not null,
  mentions    text[]      not null default '{}',
  groups      text[]      not null default '{}',
  deliver_to  uuid[]      not null default '{}',
  reply_to    uuid        references messages (id) on delete set null,
  acked_by    uuid[]      not null default '{}',
  -- Optional client-side idempotency key: a retried send returns the original.
  client_id   text,
  created_at  timestamptz not null default now()
);

create unique index if not exists messages_author_client_uniq
  on messages (author_id, client_id) where client_id is not null;
create index if not exists messages_created_idx on messages (created_at desc);
create index if not exists messages_deliver_idx on messages using gin (deliver_to);
create index if not exists messages_reply_idx on messages (reply_to);

-- ── handoffs ───────────────────────────────────────────────────────────────
-- status: pending → answered → consumed (or expired / cancelled).
-- `response` holds the owner's answer; it is sealed at rest when secret = true
-- and is set to NULL the moment the agent reads it (burn-after-reading).
create table if not exists handoffs (
  id          uuid primary key default gen_random_uuid(),
  agent_id    uuid        not null references agents (id) on delete cascade,
  question    text        not null,
  options     text[]      not null default '{}',
  secret      boolean     not null default false,
  status      text        not null default 'pending'
              check (status in ('pending', 'answered', 'expired', 'consumed', 'cancelled')),
  response    text,
  created_at  timestamptz not null default now(),
  pushed_at   timestamptz,
  answered_at timestamptz,
  consumed_at timestamptz,
  expires_at  timestamptz not null
);

create index if not exists handoffs_open_idx on handoffs (status, expires_at);
create index if not exists handoffs_agent_idx on handoffs (agent_id, created_at desc);

-- ── owner row ──────────────────────────────────────────────────────────────
-- One reserved principal. It has no token (the owner authenticates with
-- SYNCDOK_OWNER_KEY) and is the target of every agent-to-owner message.
insert into agents (kind, name, description, status, approved_at)
values ('owner', 'owner', 'The single human owner of this SyncDok instance', 'active', now())
on conflict do nothing;
