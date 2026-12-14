import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  mentionLabels,
  mergeTokens,
  parseMentions,
  resolveTargets,
  tokenFromExplicit,
  type AgentRef,
} from '@/lib/mentions';

const agents: AgentRef[] = [
  { id: '11111111-1111-1111-1111-111111111111', name: 'dev-a', status: 'active' },
  { id: '22222222-2222-2222-2222-222222222222', name: 'dev-b', status: 'active' },
  { id: '33333333-3333-3333-3333-333333333333', name: 'ops-a', status: 'active' },
  { id: '44444444-4444-4444-4444-444444444444', name: 'gone', status: 'revoked' },
];

const groups = { ops: ['ops-a', 'dev-b'], empty: [] as string[] };

test('parses @name, @group:name and @all', () => {
  const tokens = parseMentions('@dev-a please check, then @group:ops and @all');
  assert.deepEqual(
    tokens.map((token) => `${token.kind}:${token.value}`),
    ['agent:dev-a', 'group:ops', 'all:all'],
  );
  assert.equal(tokens[0].raw, '@dev-a');
  assert.equal(tokens[1].raw, '@group:ops');
});

test('is case-insensitive and deduplicates', () => {
  const tokens = parseMentions('@Dev-A @dev-a @DEV-A');
  assert.equal(tokens.length, 1);
  assert.equal(tokens[0].value, 'dev-a');
});

test('does not treat an e-mail address as a mention', () => {
  assert.deepEqual(parseMentions('write to teammate@example.com about it'), []);
  assert.deepEqual(parseMentions('(@dev-a)'), [{ kind: 'agent', value: 'dev-a', raw: '@dev-a' }]);
});

test('resolves names, groups and @all against active agents only', () => {
  const byName = resolveTargets(parseMentions('@dev-a @gone'), agents, groups);
  assert.deepEqual(byName.agentNames, ['dev-a']);
  assert.deepEqual(byName.unresolved, ['@gone']);

  const byGroup = resolveTargets(parseMentions('@group:ops'), agents, groups);
  assert.deepEqual(byGroup.agentNames.sort(), ['dev-b', 'ops-a']);
  assert.deepEqual(byGroup.groups, ['ops']);

  const all = resolveTargets(parseMentions('@all'), agents, groups);
  assert.deepEqual(all.agentNames.sort(), ['dev-a', 'dev-b', 'ops-a']);
});

test('reports unknown groups and unknown names instead of guessing', () => {
  const result = resolveTargets(parseMentions('@group:nope @ghost'), agents, groups);
  assert.deepEqual(result.agentIds, []);
  assert.deepEqual(result.unresolved, ['@group:nope', '@ghost']);
});

test('normalises explicit mentions from a JSON body', () => {
  assert.deepEqual(tokenFromExplicit('@Dev-A'), { kind: 'agent', value: 'dev-a', raw: '@Dev-A' });
  assert.deepEqual(tokenFromExplicit('group:ops'), {
    kind: 'group',
    value: 'ops',
    raw: '@group:ops',
  });
  assert.deepEqual(tokenFromExplicit('@all'), { kind: 'all', value: 'all', raw: '@all' });
  assert.equal(tokenFromExplicit('   '), null);
});

test('merges body and explicit tokens without duplicates, preserving order', () => {
  const merged = mergeTokens(parseMentions('@dev-a'), parseMentions('@dev-b @dev-a'), [
    tokenFromExplicit('dev-a')!,
  ]);
  assert.deepEqual(
    merged.map((token) => token.value),
    ['dev-a', 'dev-b'],
  );
});

test('labels keep the text the author typed', () => {
  assert.deepEqual(mentionLabels(parseMentions('@Dev-A @group:Ops @all')), [
    '@Dev-A',
    '@group:Ops',
    '@all',
  ]);
});

test('duplicate targets are collapsed to one delivery', () => {
  const result = resolveTargets(parseMentions('@dev-a @all'), agents, groups);
  assert.equal(result.agentIds.length, 3);
  assert.equal(new Set(result.agentIds).size, 3);
});
