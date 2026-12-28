import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canDisclose, formatGoalHierarchy } from '../src/lib/disclosure-policy';

test('neverShareList blocks even owner_only requests', () => {
  const res = canDisclose('ssn', 'owner_only', [{ field: 'ssn', maxTier: 'owner_only' }], ['ssn']);
  assert.equal(res.allowed, false);
  assert.equal(res.reason, 'blocked_by_never_share_list');
});

test('undeclared field fails closed and tier cap is enforced', () => {
  assert.equal(canDisclose('unknown', 'friends', [], []).allowed, false);
  const rules = [{ field: 'city', maxTier: 'friends' as const }];
  assert.equal(canDisclose('city', 'friends', rules, []).allowed, true);
  assert.equal(canDisclose('city', 'public_summary', rules, []).allowed, false);
  assert.equal(formatGoalHierarchy({ company: 'Acme', goal: 'G1', task: 'T1' }), 'Acme -> G1 -> T1');
});
