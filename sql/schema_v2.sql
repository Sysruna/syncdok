-- SPDX-License-Identifier: Apache-2.0
-- ── v2 Wire Runtime & Contention-Free Delivery Tables (Sysruna v0.2.2+) ──
create table if not exists workspace_cursors (
  workspace_id     text primary key default 'default',
  workspace_cursor bigint not null default 0,
  policy_rev       text not null default '1',
  updated_at       timestamptz not null default now()
);

create table if not exists work_leases (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   text not null default 'default',
  work_digest    text not null,
  holder_agent   uuid references agents (id) on delete cascade,
  lease_ttl_sec  integer not null check (lease_ttl_sec between 30 and 3600),
  expires_at     timestamptz not null,
  created_at     timestamptz not null default now()
);
create unique index if not exists work_leases_active_uniq
  on work_leases (workspace_id, work_digest);

create table if not exists agent_sessions (
  id           uuid primary key default gen_random_uuid(),
  agent_id     uuid not null references agents (id) on delete cascade,
  dpop_jkt     text,
  expires_at   timestamptz not null,
  created_at   timestamptz not null default now()
);

create table if not exists message_deliveries (
  message_id   uuid not null references messages (id) on delete cascade,
  agent_id     uuid not null references agents (id) on delete cascade,
  delivered_at timestamptz not null default now(),
  acked_at     timestamptz,
  primary key (message_id, agent_id)
);
create index if not exists message_deliveries_unacked_idx
  on message_deliveries (agent_id) where acked_at is null;
