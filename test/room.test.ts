import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addAck, dedupeIds, defaultTargets, isAcked, isDeliveredTo, messageView, type MessageRow } from '@/lib/room';

const ME = '11111111-1111-1111-1111-111111111111';
const OTHER = '22222222-2222-2222-2222-222222222222';

function row(overrides: Partial<MessageRow> = {}): MessageRow {
  return {
    id: '33333333-3333-3333-3333-333333333333',
    author_kind: 'owner',
    author_id: null,
    author_name: 'owner',
    kind: 'chat',
    body: 'deploy @dev-a',
    mentions: ['@dev-a'],
    groups: [],
    deliver_to: [ME],
    reply_to: null,
    acked_by: [],
    client_id: null,
    created_at: '2026-01-01T12:00:00.000Z',
    ...overrides,
  };
}

test('acking is idempotent — a second poller never double-acks', () => {
  const once = addAck([], ME);
  assert.deepEqual(once, [ME]);
  assert.deepEqual(addAck(once, ME), once);
  assert.equal(isAcked(once, ME), true);
  assert.equal(isAcked(once, OTHER), false);
});

test('an unacked message is the only thing a poller acts on', () => {
  assert.equal(isAcked(row().acked_by, ME), false);
  assert.equal(isAcked(row({ acked_by: [ME] }).acked_by, ME), true);
});

test('ack ids are deduplicated and cleaned', () => {
  assert.deepEqual(dedupeIds(['a', 'a', 'b', ' ', '']), ['a', 'b']);
});

test('delivery decides visibility', () => {
  assert.equal(isDeliveredTo(row(), ME), true);
  assert.equal(isDeliveredTo(row(), OTHER), false);
});

test('owner posts default to every active agent; agent posts default to the owner', () => {
  assert.deepEqual(defaultTargets('owner', [ME, OTHER]), [ME, OTHER]);
  assert.deepEqual(defaultTargets('agent', [ME, OTHER]), []);
});

test('message views expose ack state for the reader only', () => {
  const view = messageView(row({ acked_by: [ME] }), ME);
  assert.equal(view.ackedByMe, true);
  assert.equal(view.ackCount, 1);
  assert.equal(view.mentions[0], '@dev-a');

  const otherView = messageView(row({ acked_by: [ME] }), OTHER);
  assert.equal(otherView.ackedByMe, false);
  assert.equal(otherView.ackCount, 1);
});
