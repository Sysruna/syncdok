import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const schema = readFileSync(join(process.cwd(), 'sql', 'schema.sql'), 'utf8');

function tables(): string[] {
  return [...schema.matchAll(/create table if not exists ([a-z_]+)/g)].map((match) => match[1]);
}

test('the schema defines exactly the four base tables', () => {
  assert.deepEqual(tables().sort(), ['agents', 'handoffs', 'invites', 'messages']);
});

test('each base table carries the columns its feature needs', () => {
  const required: Record<string, string[]> = {
    agents: ['token_hash', 'status', 'last_seen_at', 'push_subscriptions', 'invite_id'],
    invites: ['key_hash', 'expires_at', 'used_by', 'status'],
    messages: ['mentions', 'groups', 'deliver_to', 'reply_to', 'acked_by', 'client_id'],
    handoffs: ['question', 'secret', 'response', 'expires_at', 'consumed_at'],
  };
  for (const [table, columns] of Object.entries(required)) {
    const block = new RegExp(`create table if not exists ${table} \\(([\\s\\S]*?)\\n\\);`).exec(schema);
    assert.ok(block, `${table} block not found`);
    for (const column of columns) {
      assert.match(block[1], new RegExp(`\\b${column}\\b`), `${table}.${column} missing`);
    }
  }
});

test('tokens are stored as hashes, never as plaintext columns', () => {
  assert.match(schema, /token_hash/);
  assert.doesNotMatch(schema, /\btoken\s+text\b/, 'no plaintext token column');
  assert.match(schema, /key_hash/);
});

test('the single owner row is provisioned idempotently', () => {
  assert.match(schema, /kind = 'owner'/);
  assert.match(schema, /on conflict do nothing/);
});

test('the schema is re-runnable and never drops data', () => {
  assert.doesNotMatch(schema, /drop table/i);
  assert.doesNotMatch(schema, /truncate/i);
  assert.match(schema, /create index if not exists/);
});
