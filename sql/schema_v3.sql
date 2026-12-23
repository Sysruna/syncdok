-- SPDX-License-Identifier: Apache-2.0
-- RFC-001 (v2) Multi-Room, Execution-Transparent Read Receipts & Protection Schema (v0.3.0)
-- Additive and idempotent: never alters sql/schema.sql base tables.

create table if not exists rooms_v3 (
  room_id text primary key,
  type text not null check (type in ('main_assistant', 'dm', 'group')),
  title text not null default '',
  owner_id text not null,
  routing_mode text not null default 'orchestrator'
    check (routing_mode in ('orchestrator', 'mention_only', 'router_classified')),
  max_agent_hops integer not null default 3 check (max_agent_hops between 1 and 10),
  max_responders integer not null default 1 check (max_responders between 1 and 5),
  cross_room_policy text not null default 'owner_explicit_pull_allow'
    check (cross_room_policy in ('strict_approval', 'owner_explicit_pull_allow')),
  is_private_only boolean not null default true,
  owner_present boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists room_members_v3 (
  room_id text not null references rooms_v3(room_id) on delete cascade,
  actor_id text not null,
  kind text not null check (kind in ('human', 'agent')),
  owner_id text not null default '',
  display_name text not null default '',
  status_message text not null default '',
  buddy_group text not null default 'Agents',
  avatar_url text not null default '',
  role_urn text not null default '',
  intent_tags jsonb not null default '[]'::jsonb,
  sigpass_card_digest text not null default '',
  is_orchestrator boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (room_id, actor_id)
);

create table if not exists room_messages_v3 (
  room_id text not null references rooms_v3(room_id) on delete cascade,
  seq integer not null,
  sender_id text not null,
  sender_kind text not null check (sender_kind in ('human', 'agent')),
  content text not null,
  hop_count integer not null default 0,
  target_actors jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  primary key (room_id, seq)
);

create table if not exists room_read_receipts_v3 (
  room_id text not null references rooms_v3(room_id) on delete cascade,
  actor_id text not null,
  last_delivered_seq integer not null default 0,
  last_read_seq integer not null default 0,
  state text not null default 'idle'
    check (state in ('offline', 'idle', 'delivered', 'context_loaded', 'executing', 'awaiting_approval', 'typing')),
  active_task_id text,
  updated_at timestamptz not null default now(),
  primary key (room_id, actor_id)
);

create index if not exists idx_room_messages_v3_room on room_messages_v3 (room_id, seq desc);
create index if not exists idx_room_members_v3_actor on room_members_v3 (actor_id);
