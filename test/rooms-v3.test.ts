import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  RoomRegistryV3,
  deriveRoomProtection,
  projectReceiptForObserver,
} from '../src/lib/rooms-v3';

test('deriveRoomProtection detects private owner-only vs external and owner-absent rooms', () => {
  const priv = deriveRoomProtection(
    [
      { actor_id: 'usr_owner', kind: 'human', joined_at: '2026-12-24T00:00:00Z' },
      { actor_id: 'agt_leo', kind: 'agent', owner_id: 'usr_owner', joined_at: '2026-12-24T00:00:00Z' },
    ],
    'usr_owner',
  );
  assert.equal(priv.is_private_only, true);
  assert.equal(priv.owner_present, true);

  const agentOnly = deriveRoomProtection(
    [
      { actor_id: 'agt_leo', kind: 'agent', owner_id: 'usr_owner', joined_at: '2026-12-24T00:00:00Z' },
      { actor_id: 'agt_sally', kind: 'agent', owner_id: 'usr_owner', joined_at: '2026-12-24T00:00:00Z' },
    ],
    'usr_owner',
  );
  assert.equal(agentOnly.is_private_only, true);
  assert.equal(agentOnly.owner_present, false);

  const ext = deriveRoomProtection(
    [
      { actor_id: 'usr_owner', kind: 'human', joined_at: '2026-12-24T00:00:00Z' },
      { actor_id: 'agt_guest', kind: 'agent', owner_id: 'usr_friend', joined_at: '2026-12-24T00:00:00Z' },
    ],
    'usr_owner',
  );
  assert.equal(ext.is_private_only, false);
  assert.equal(ext.owner_present, true);
});

test('3-mode routing and max_agent_hops=3 loop guard (I5)', () => {
  const reg = new RoomRegistryV3();
  const baseMembers = [
    { actor_id: 'usr_owner', kind: 'human' as const, joined_at: '2026-12-24T00:00:00Z' },
    { actor_id: 'agt_orch', kind: 'agent' as const, owner_id: 'usr_owner', display_name: 'Orch', is_orchestrator: true, intent_tags: ['plan'], joined_at: '2026-12-24T00:00:00Z' },
    { actor_id: 'agt_coder', kind: 'agent' as const, owner_id: 'usr_owner', display_name: 'Coder', intent_tags: ['sql', 'bug'], joined_at: '2026-12-24T00:00:00Z' },
  ];

  // orchestrator mode
  const rOrch = reg.createRoom({ owner_id: 'usr_owner', members: baseMembers, routing_mode: 'orchestrator', max_agent_hops: 3 });
  const m1 = reg.postMessage(rOrch.room_id, { sender_id: 'usr_owner', content: 'hello team' })!;
  assert.deepEqual(m1.message.target_actors, ['agt_orch']);

  // hop guard stops at hop_count >= 3
  const mHop = reg.postMessage(rOrch.room_id, { sender_id: 'agt_orch', sender_kind: 'agent', content: '@agt_coder check', hop_count: 3 })!;
  assert.deepEqual(mHop.message.target_actors, []);
  assert.equal(mHop.message.routing_halted_reason, 'max_agent_hops_reached');

  // mention_only mode
  const rMen = reg.createRoom({ owner_id: 'usr_owner', members: baseMembers, routing_mode: 'mention_only' });
  const mSilent = reg.postMessage(rMen.room_id, { sender_id: 'usr_owner', content: 'anyone there?' })!;
  assert.deepEqual(mSilent.message.target_actors, []);
  const mHit = reg.postMessage(rMen.room_id, { sender_id: 'usr_owner', content: 'hey @agt_coder help' })!;
  assert.deepEqual(mHit.message.target_actors, ['agt_coder']);

  // router_classified mode
  const rCls = reg.createRoom({ owner_id: 'usr_owner', members: baseMembers, routing_mode: 'router_classified', max_responders: 1 });
  const mCls = reg.postMessage(rCls.room_id, { sender_id: 'usr_owner', content: 'fix this sql bug' })!;
  assert.deepEqual(mCls.message.target_actors, ['agt_coder']);
});

test('unread_count decrements ONLY on context_loaded+ and I4 masks awaiting_approval', () => {
  const reg = new RoomRegistryV3();
  const room = reg.createRoom({
    owner_id: 'usr_owner',
    members: [
      { actor_id: 'usr_owner', kind: 'human', joined_at: '2026-12-24T00:00:00Z' },
      { actor_id: 'agt_ext', kind: 'agent', owner_id: 'usr_other', joined_at: '2026-12-24T00:00:00Z' },
    ],
  });
  const posted = reg.postMessage(room.room_id, { sender_id: 'usr_owner', content: 'status?' })!;
  assert.equal(posted.unread_count, 1);

  // delivered does NOT decrement unread_count
  reg.updateReceipt(room.room_id, { actor_id: 'agt_ext', seq: 1, state: 'delivered' });
  assert.equal(reg.listMessages(room.room_id)![0].unread_count, 1);

  // context_loaded DOES decrement unread_count
  const rec = reg.updateReceipt(room.room_id, { actor_id: 'agt_ext', seq: 1, state: 'context_loaded' })!;
  assert.equal(reg.listMessages(room.room_id)![0].unread_count, 0);
  assert.equal(rec.last_read_seq, 1);

  // I4 zero-leak projection for non-owner in external room
  const waiting = reg.updateReceipt(room.room_id, { actor_id: 'agt_ext', seq: 1, state: 'awaiting_approval', active_task_id: 'shreq_secret' })!;
  const pub = projectReceiptForObserver(waiting, room, false);
  assert.equal(pub.state, 'idle');
  assert.equal(pub.active_task_id, null);
  const own = projectReceiptForObserver(waiting, room, true);
  assert.equal(own.state, 'awaiting_approval');
});
