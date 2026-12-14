import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  canAnswer,
  effectiveStatus,
  pollDelayMs,
  viewForAgent,
  viewForOwner,
  type HandoffRow,
} from '@/lib/handoff-state';

const now = new Date('2026-01-01T12:00:00.000Z');

function row(overrides: Partial<HandoffRow> = {}): HandoffRow {
  return {
    id: '11111111-1111-1111-1111-111111111111',
    agent_id: '22222222-2222-2222-2222-222222222222',
    question: 'Ship it?',
    options: ['yes', 'no'],
    secret: false,
    status: 'pending',
    response: null,
    created_at: '2026-01-01T11:55:00.000Z',
    pushed_at: null,
    answered_at: null,
    consumed_at: null,
    expires_at: '2026-01-01T12:15:00.000Z',
    ...overrides,
  };
}

test('a pending request becomes expired when its deadline passes', () => {
  assert.equal(effectiveStatus(row(), now), 'pending');
  assert.equal(effectiveStatus(row(), new Date('2026-01-01T12:16:00.000Z')), 'expired');
});

test('an answered request keeps its answer past the deadline', () => {
  const answered = row({ status: 'answered', response: 'yes', answered_at: '2026-01-01T11:59:00.000Z' });
  assert.equal(effectiveStatus(answered, new Date('2026-01-01T13:00:00.000Z')), 'answered');
  assert.equal(viewForAgent(answered, now, 'yes').response, 'yes');
});

test('only a live pending request can be answered', () => {
  assert.equal(canAnswer(row(), now), true);
  assert.equal(canAnswer(row(), new Date('2026-01-01T12:20:00.000Z')), false);
  assert.equal(canAnswer(row({ status: 'consumed' }), now), false);
  assert.equal(canAnswer(row({ status: 'answered' }), now), false);
});

test('the owner view never echoes a secret answer', () => {
  const secretAnswered = row({
    secret: true,
    status: 'answered',
    response: 'sd1.aaa.bbb.ccc',
  });
  const ownerView = viewForOwner(secretAnswered, now);
  assert.equal(ownerView.response, '[sealed]');
  assert.equal(ownerView.secret, true);

  const plain = viewForOwner(row({ status: 'answered', response: 'yes' }), now);
  assert.equal(plain.response, 'yes');
});

test('views report remaining time and clamp at zero', () => {
  const view = viewForAgent(row(), now);
  assert.equal(view.expiresInSeconds, 15 * 60);
  const late = viewForAgent(row(), new Date('2026-01-02T00:00:00.000Z'));
  assert.equal(late.expiresInSeconds, 0);
  assert.equal(late.status, 'expired');
});

test('poll backoff stays gentle and bounded', () => {
  assert.ok(pollDelayMs(0) >= 1000);
  assert.ok(pollDelayMs(50) <= 3000);
  assert.ok(pollDelayMs(3) >= pollDelayMs(1));
});
