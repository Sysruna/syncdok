import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  AGENT_TOKEN_PREFIX,
  INVITE_KEY_PREFIX,
  issueAgentToken,
  issueInviteKey,
  normalizeAgentName,
  safeEqual,
  sha256Hex,
  signOwnerSession,
  validateAgentName,
  verifyOwnerSession,
} from '@/lib/auth';

test('agent tokens are prefixed, random and hashed at rest', () => {
  const first = issueAgentToken();
  const second = issueAgentToken();
  assert.ok(first.token.startsWith(AGENT_TOKEN_PREFIX));
  assert.notEqual(first.token, second.token);
  assert.equal(first.hash.length, 64);
  assert.match(first.hash, /^[0-9a-f]{64}$/);
  assert.equal(first.hash, sha256Hex(first.token));
  assert.ok(first.token.startsWith(first.prefix));
  assert.ok(!first.prefix.endsWith('…'));
});

test('invite keys are separate from agent tokens', () => {
  const invite = issueInviteKey();
  assert.ok(invite.token.startsWith(INVITE_KEY_PREFIX));
  assert.ok(!invite.token.startsWith(AGENT_TOKEN_PREFIX));
  assert.equal(invite.hash, sha256Hex(invite.token));
});

test('hashes are stable and comparison is constant-time safe', () => {
  assert.equal(sha256Hex('abc'), sha256Hex('abc'));
  assert.notEqual(sha256Hex('abc'), sha256Hex('abd'));
  assert.equal(safeEqual('token', 'token'), true);
  assert.equal(safeEqual('token', 'tokeN'), false);
  assert.equal(safeEqual('short', 'longer-value'), false);
  assert.equal(safeEqual('', ''), true);
});

test('agent names are validated against the routing grammar', () => {
  assert.equal(validateAgentName('dev-a'), null);
  assert.equal(validateAgentName('빌드봇'), null);
  assert.equal(validateAgentName('agent_01.2'), null);
  assert.equal(validateAgentName('a'), 'name_length');
  assert.equal(validateAgentName('has space'), 'name_charset');
  assert.equal(validateAgentName('@all'), 'name_reserved');
  assert.equal(validateAgentName('OWNER'), 'name_reserved');
  assert.equal(normalizeAgentName('  @@dev-a '), 'dev-a');
});

test('owner session cookies are signed and expire', () => {
  const secret = 'test-secret-value';
  const now = Date.UTC(2026, 0, 1, 0, 0, 0);
  const cookie = signOwnerSession(now + 60_000, secret);

  assert.equal(signOwnerSession(now + 60_000, secret), cookie);
  assert.equal(verifyOwnerSession(cookie, now, secret), true);
  assert.equal(verifyOwnerSession(cookie, now + 61_000, secret), false, 'expired');
  assert.equal(verifyOwnerSession(cookie, now, 'other-secret'), false, 'wrong secret');

  const [exp, sig] = cookie.split('.');
  assert.equal(verifyOwnerSession(`${Number(exp) + 60}.${sig}`, now, secret), false, 'tampered expiry');
  assert.equal(verifyOwnerSession('', now, secret), false);
  assert.equal(verifyOwnerSession(null, now, secret), false);
  assert.equal(verifyOwnerSession(cookie, now, ''), false, 'no secret configured');
});
