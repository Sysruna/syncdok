import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';

import { decodeSealKey, isSealed, open, seal } from '@/lib/seal';

const key = randomBytes(32);

test('seal and open round-trip unicode text', () => {
  const plaintext = 'Approve the deploy? 예 / 아니오 · 12:30';
  const sealed = seal(plaintext, key);
  assert.ok(isSealed(sealed));
  assert.notEqual(sealed, plaintext);
  assert.ok(!sealed.includes('Approve'), 'ciphertext must not contain the plaintext');
  assert.equal(open(sealed, key), plaintext);
});

test('every seal uses a fresh IV', () => {
  const first = seal('same text', key);
  const second = seal('same text', key);
  assert.notEqual(first, second);
  assert.equal(open(first, key), 'same text');
  assert.equal(open(second, key), 'same text');
});

test('tampering is detected (AEAD)', () => {
  const sealed = seal('answer', key);
  const parts = sealed.split('.');
  const flipped = `${parts[0]}.${parts[1]}.${parts[2]}.${parts[3].slice(0, -2)}AA`;
  assert.throws(() => open(flipped, key));

  const otherKey = randomBytes(32);
  assert.throws(() => open(sealed, otherKey), 'wrong key must not decrypt');
});

test('malformed payloads are rejected', () => {
  assert.equal(isSealed('plain text'), false);
  assert.equal(isSealed('sd1.only.three'), false);
  assert.throws(() => open('not-a-sealed-value', key));
});

test('the seal key must be 32 bytes', () => {
  assert.equal(decodeSealKey(randomBytes(32).toString('base64')).length, 32);
  assert.throws(() => decodeSealKey(randomBytes(16).toString('base64')), /seal_key_invalid|32 bytes/);
});
