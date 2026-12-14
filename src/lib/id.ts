/** UUID helpers so a malformed id fails as 400 instead of a database error. */
import { badRequest } from '@/lib/http';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function requireUuid(value: unknown, field: string): string {
  if (!isUuid(value)) throw badRequest(`${field}_invalid`, `${field} must be a UUID`);
  return value;
}

export function requireUuidArray(value: unknown, field: string, max = 100): string[] {
  if (!Array.isArray(value) || value.length === 0) throw badRequest(`${field}_required`);
  if (value.length > max) throw badRequest(`${field}_too_many`);
  const out: string[] = [];
  for (const item of value) {
    if (!isUuid(item)) throw badRequest(`${field}_invalid`);
    if (!out.includes(item)) out.push(item);
  }
  return out;
}
