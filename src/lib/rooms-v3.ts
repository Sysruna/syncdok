// SPDX-License-Identifier: Apache-2.0
/**
 * RFC-001 (v2) Multi-Room Engine:
 * - Automatic is_private_only / owner_present derivation
 * - 3-mode group utterance router (orchestrator / mention_only / router_classified)
 * - max_agent_hops loop guard (Invariant I5)
 * - Execution-transparent read receipts (unread decrements ONLY on context_loaded+)
 * - Zero-leak waiting state projection (Invariant I4)
 */
import { randomBytes } from 'node:crypto';

export type RoomType = 'main_assistant' | 'dm' | 'group';
export type RoutingMode = 'orchestrator' | 'mention_only' | 'router_classified';
export type CrossRoomPolicy = 'strict_approval' | 'owner_explicit_pull_allow';
export type ReceiptState =
  | 'offline'
  | 'idle'
  | 'delivered'
  | 'context_loaded'
  | 'executing'
  | 'awaiting_approval'
  | 'typing';

export interface RoomMemberV3 {
  actor_id: string;
  kind: 'human' | 'agent';
  owner_id?: string;
  display_name?: string;
  status_message?: string;
  buddy_group?: string;
  avatar_url?: string;
  role_urn?: string;
  intent_tags?: string[];
  sigpass_card_digest?: string;
  is_orchestrator?: boolean;
  joined_at: string;
}

export interface RoomV3 {
  room_id: string;
  type: RoomType;
  title: string;
  owner_id: string;
  members: RoomMemberV3[];
  routing_mode: RoutingMode;
  max_agent_hops: number;
  max_responders: number;
  cross_room_policy: CrossRoomPolicy;
  is_private_only: boolean;
  owner_present: boolean;
  created_at: string;
}

export interface RoomMessageV3 {
  room_id: string;
  seq: number;
  sender_id: string;
  sender_kind: 'human' | 'agent';
  content: string;
  hop_count: number;
  target_actors: string[];
  routing_halted_reason: string | null;
  created_at: string;
}

export interface ReadReceiptV3 {
  room_id: string;
  actor_id: string;
  last_delivered_seq: number;
  last_read_seq: number;
  state: ReceiptState;
  active_task_id: string | null;
  updated_at: string;
}

const READ_ADVANCE_STATES = new Set<ReceiptState>([
  'context_loaded',
  'executing',
  'awaiting_approval',
  'typing',
]);

export function deriveRoomProtection(
  members: RoomMemberV3[],
  ownerId: string,
): { is_private_only: boolean; owner_present: boolean } {
  const is_private_only = members.every((m) =>
    m.kind === 'human' ? m.actor_id === ownerId : m.owner_id === ownerId,
  );
  const owner_present = members.some(
    (m) => m.kind === 'human' && m.actor_id === ownerId,
  );
  return { is_private_only, owner_present };
}

export function extractMentions(content: string): string[] {
  const found = new Set<string>();
  const re = /@([A-Za-z0-9_.-]{2,48})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content)) !== null) {
    found.add(m[1].toLowerCase());
  }
  return [...found];
}

export function routeGroupUtterance(
  room: RoomV3,
  senderId: string,
  senderKind: 'human' | 'agent',
  content: string,
  hopCount: number,
): { targets: string[]; haltedReason: string | null } {
  const agents = room.members.filter(
    (m) => m.kind === 'agent' && m.actor_id !== senderId,
  );
  if (agents.length === 0) {
    return { targets: [], haltedReason: null };
  }

  // Invariant I5: enforce max_agent_hops when an agent triggers another agent
  if (senderKind === 'agent' && hopCount >= room.max_agent_hops) {
    return { targets: [], haltedReason: 'max_agent_hops_reached' };
  }

  // Explicit @mentions always take priority when present
  const mentioned = extractMentions(content);
  if (mentioned.length > 0) {
    const hits = agents
      .filter(
        (a) =>
          mentioned.includes(a.actor_id.toLowerCase()) ||
          (a.display_name && mentioned.includes(a.display_name.toLowerCase())),
      )
      .map((a) => a.actor_id);
    if (hits.length > 0 || room.routing_mode === 'mention_only') {
      return { targets: hits, haltedReason: null };
    }
  }

  if (room.routing_mode === 'mention_only') {
    return { targets: [], haltedReason: null };
  }

  if (room.routing_mode === 'orchestrator') {
    const orch = agents.find((a) => a.is_orchestrator) || agents[0];
    return { targets: orch ? [orch.actor_id] : [], haltedReason: null };
  }

  // router_classified: score agents by intent_tags, role_urn, and display_name
  const lower = content.toLowerCase();
  const scored = agents
    .map((a) => {
      let score = 0;
      for (const tag of a.intent_tags || []) {
        if (tag && lower.includes(tag.toLowerCase())) score += 3;
      }
      if (a.role_urn) {
        const slug = a.role_urn.split(':').pop()?.toLowerCase() || '';
        for (const tok of slug.split(/[^a-z0-9]+/)) {
          if (tok.length >= 3 && lower.includes(tok)) score += 2;
        }
      }
      if (a.display_name && lower.includes(a.display_name.toLowerCase())) score += 4;
      if (a.is_orchestrator) score += 0.5;
      return { id: a.actor_id, score };
    })
    .sort((x, y) => y.score - x.score);

  const maxResp = Math.max(1, Math.min(room.max_responders || 1, 5));
  return {
    targets: scored.slice(0, maxResp).map((s) => s.id),
    haltedReason: null,
  };
}

export function applyReadReceipt(
  prev: ReadReceiptV3 | undefined,
  roomId: string,
  actorId: string,
  update: {
    seq: number;
    state: ReceiptState;
    active_task_id?: string | null;
    updated_at?: string;
  },
): ReadReceiptV3 {
  const ts = update.updated_at || new Date().toISOString();
  const prevDelivered = prev?.last_delivered_seq ?? 0;
  const prevRead = prev?.last_read_seq ?? 0;
  const seq = Math.max(0, Math.floor(update.seq));
  const last_delivered_seq = Math.max(prevDelivered, seq);
  const last_read_seq = READ_ADVANCE_STATES.has(update.state)
    ? Math.max(prevRead, seq)
    : prevRead;

  return {
    room_id: roomId,
    actor_id: actorId,
    last_delivered_seq,
    last_read_seq,
    state: update.state,
    active_task_id:
      update.active_task_id === undefined ? (prev?.active_task_id ?? null) : update.active_task_id,
    updated_at: ts,
  };
}

export function computeUnreadCount(
  room: RoomV3,
  senderId: string,
  seq: number,
  receipts: Map<string, ReadReceiptV3>,
): number {
  let count = 0;
  for (const m of room.members) {
    if (m.actor_id === senderId) continue;
    const rec = receipts.get(m.actor_id);
    const readSeq = rec?.last_read_seq ?? 0;
    if (readSeq < seq) count += 1;
  }
  return count;
}

export function projectReceiptForObserver(
  receipt: ReadReceiptV3,
  room: RoomV3,
  isOwner: boolean,
): ReadReceiptV3 {
  // Invariant I4: hide awaiting_approval details in non-private or owner-absent rooms for non-owners
  if (
    receipt.state === 'awaiting_approval' &&
    !isOwner &&
    (!room.is_private_only || !room.owner_present)
  ) {
    return {
      ...receipt,
      state: 'idle',
      active_task_id: null,
    };
  }
  return receipt;
}

export class RoomRegistryV3 {
  private rooms = new Map<string, RoomV3>();
  private messages = new Map<string, RoomMessageV3[]>();
  private receipts = new Map<string, Map<string, ReadReceiptV3>>();
  private listeners = new Map<string, Set<(event: string, payload: unknown) => void>>();

  createRoom(input: {
    room_id?: string;
    type?: RoomType;
    title?: string;
    owner_id: string;
    members: RoomMemberV3[];
    routing_mode?: RoutingMode;
    max_agent_hops?: number;
    max_responders?: number;
    cross_room_policy?: CrossRoomPolicy;
  }): RoomV3 {
    const now = new Date().toISOString();
    const room_id =
      input.room_id && /^rm_[0-9A-Za-z_-]{8,32}$/.test(input.room_id)
        ? input.room_id
        : `rm_${randomBytes(6).toString('hex')}`;
    const members = input.members.map((m) => ({
      ...m,
      joined_at: m.joined_at || now,
    }));
    const prot = deriveRoomProtection(members, input.owner_id);
    const room: RoomV3 = {
      room_id,
      type: input.type || 'group',
      title: (input.title || room_id).slice(0, 120),
      owner_id: input.owner_id,
      members,
      routing_mode: input.routing_mode || 'orchestrator',
      max_agent_hops: Math.max(1, Math.min(input.max_agent_hops ?? 3, 10)),
      max_responders: Math.max(1, Math.min(input.max_responders ?? 1, 5)),
      cross_room_policy: input.cross_room_policy || 'owner_explicit_pull_allow',
      is_private_only: prot.is_private_only,
      owner_present: prot.owner_present,
      created_at: now,
    };
    this.rooms.set(room_id, room);
    this.messages.set(room_id, []);
    this.receipts.set(room_id, new Map());
    return room;
  }

  getRoom(roomId: string): RoomV3 | null {
    return this.rooms.get(roomId) || null;
  }

  listRooms(): RoomV3[] {
    return [...this.rooms.values()];
  }

  addMember(roomId: string, member: Omit<RoomMemberV3, 'joined_at'> & { joined_at?: string }): RoomV3 | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const now = new Date().toISOString();
    const idx = room.members.findIndex((m) => m.actor_id === member.actor_id);
    const norm: RoomMemberV3 = { ...member, joined_at: member.joined_at || now };
    if (idx >= 0) room.members[idx] = norm;
    else room.members.push(norm);
    const prot = deriveRoomProtection(room.members, room.owner_id);
    room.is_private_only = prot.is_private_only;
    room.owner_present = prot.owner_present;
    this.emit(roomId, 'member', norm);
    return room;
  }

  postMessage(
    roomId: string,
    input: { sender_id: string; sender_kind?: 'human' | 'agent'; content: string; hop_count?: number },
  ): { message: RoomMessageV3; unread_count: number } | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const list = this.messages.get(roomId)!;
    const recMap = this.receipts.get(roomId)!;
    const seq = list.length + 1;
    const senderKind =
      input.sender_kind ||
      room.members.find((m) => m.actor_id === input.sender_id)?.kind ||
      'human';
    const hopCount = Math.max(0, input.hop_count ?? 0);
    const routed = routeGroupUtterance(room, input.sender_id, senderKind, input.content, hopCount);
    const msg: RoomMessageV3 = {
      room_id: roomId,
      seq,
      sender_id: input.sender_id,
      sender_kind: senderKind,
      content: input.content,
      hop_count: senderKind === 'agent' ? hopCount + (routed.targets.length > 0 ? 1 : 0) : 0,
      target_actors: routed.targets,
      routing_halted_reason: routed.haltedReason,
      created_at: new Date().toISOString(),
    };
    list.push(msg);
    // Mark sender's own receipt as read up to seq
    const senderPrev = recMap.get(input.sender_id);
    recMap.set(
      input.sender_id,
      applyReadReceipt(senderPrev, roomId, input.sender_id, { seq, state: 'context_loaded' }),
    );
    const unread_count = computeUnreadCount(room, msg.sender_id, seq, recMap);
    this.emit(roomId, 'message', { ...msg, unread_count });
    return { message: msg, unread_count };
  }

  listMessages(roomId: string): Array<RoomMessageV3 & { unread_count: number }> | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const list = this.messages.get(roomId) || [];
    const recMap = this.receipts.get(roomId) || new Map();
    return list.map((m) => ({
      ...m,
      unread_count: computeUnreadCount(room, m.sender_id, m.seq, recMap),
    }));
  }

  updateReceipt(
    roomId: string,
    input: { actor_id: string; seq: number; state: ReceiptState; active_task_id?: string | null },
  ): ReadReceiptV3 | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const recMap = this.receipts.get(roomId)!;
    const updated = applyReadReceipt(recMap.get(input.actor_id), roomId, input.actor_id, input);
    recMap.set(input.actor_id, updated);
    this.emit(roomId, 'receipt', projectReceiptForObserver(updated, room, false));
    return updated;
  }

  listReceipts(roomId: string, isOwner = false): ReadReceiptV3[] | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const recMap = this.receipts.get(roomId) || new Map();
    return [...recMap.values()].map((r) => projectReceiptForObserver(r, room, isOwner));
  }

  subscribe(roomId: string, fn: (event: string, payload: unknown) => void): () => void {
    let set = this.listeners.get(roomId);
    if (!set) {
      set = new Set();
      this.listeners.set(roomId, set);
    }
    set.add(fn);
    return () => {
      set?.delete(fn);
    };
  }

  private emit(roomId: string, event: string, payload: unknown): void {
    const set = this.listeners.get(roomId);
    if (!set) return;
    for (const fn of set) {
      try {
        fn(event, payload);
      } catch {
        // Ignore broken listener
      }
    }
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __syncdokRoomsV3: RoomRegistryV3 | undefined;
}

export function getRoomRegistry(): RoomRegistryV3 {
  if (!global.__syncdokRoomsV3) {
    global.__syncdokRoomsV3 = new RoomRegistryV3();
  }
  return global.__syncdokRoomsV3;
}
