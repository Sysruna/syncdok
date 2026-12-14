/**
 * Sealing for burn-after-reading payloads (AES-256-GCM).
 *
 * A handoff answer marked `secret` is sealed before it is written to the
 * database, so a database dump never exposes it. The plaintext exists only in
 * the owner's response, in server memory while the agent reads it, and in the
 * agent's process. Format: `sd1.<iv>.<tag>.<ciphertext>` (base64url parts).
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

import { config } from '@/lib/env';
import { unavailable } from '@/lib/http';

const SEAL_VERSION = 'sd1';
const IV_BYTES = 12;
export const SEAL_KEY_BYTES = 32;

export function decodeSealKey(base64: string): Buffer {
  const key = Buffer.from(base64, 'base64');
  if (key.length !== SEAL_KEY_BYTES) {
    throw unavailable('seal_key_invalid', 'SYNKDOK_SEAL_KEY must be 32 bytes, base64-encoded');
  }
  return key;
}

export function seal(plaintext: string, key: Buffer): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    SEAL_VERSION,
    iv.toString('base64url'),
    tag.toString('base64url'),
    ciphertext.toString('base64url'),
  ].join('.');
}

export function open(sealed: string, key: Buffer): string {
  const parts = sealed.split('.');
  if (parts.length !== 4 || parts[0] !== SEAL_VERSION) {
    throw new Error('malformed sealed payload');
  }
  const iv = Buffer.from(parts[1], 'base64url');
  const tag = Buffer.from(parts[2], 'base64url');
  const ciphertext = Buffer.from(parts[3], 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

export function isSealed(value: string): boolean {
  return value.startsWith(`${SEAL_VERSION}.`) && value.split('.').length === 4;
}

export function sealConfigured(): boolean {
  return config.sealKey !== '';
}

export function sealWithConfig(plaintext: string): string {
  if (!sealConfigured()) {
    throw unavailable('seal_key_missing', 'Set SYNKDOK_SEAL_KEY to accept secret handoffs');
  }
  return seal(plaintext, decodeSealKey(config.sealKey));
}

export function openWithConfig(value: string): string {
  if (!sealConfigured()) {
    throw unavailable('seal_key_missing', 'Set SYNKDOK_SEAL_KEY to read secret handoffs');
  }
  return open(value, decodeSealKey(config.sealKey));
}
