/**
 * Runtime configuration. Every value comes from the environment; nothing here
 * is required at build time, so `next build` works without a database.
 */

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export interface SyncDokConfig {
  databaseUrl: string;
  dbSsl: boolean;
  ownerKey: string;
  baseUrl: string;
  cookieSecret: string;
  groups: Record<string, string[]>;
  sealKey: string;
  vapid: VapidConfig;
  inviteTtlHours: number;
  handoffTtlMinutes: number;
  consoleSessionHours: number;
  version: string;
}

function str(name: string, fallback = ''): string {
  const value = process.env[name];
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback;
}

function num(name: string, fallback: number, min: number, max: number): number {
  const raw = str(name);
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(parsed, min), max);
}

/** Parse the `@group` routing table. Invalid JSON is ignored, not fatal. */
export function parseGroups(raw: string | undefined): Record<string, string[]> {
  if (!raw || raw.trim() === '') return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string[]> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      const group = key.trim().toLowerCase();
      if (!group) continue;
      if (!Array.isArray(value)) continue;
      const names = value.filter((item): item is string => typeof item === 'string' && item.trim() !== '');
      if (names.length > 0) out[group] = names.map((n) => n.trim());
    }
    return out;
  } catch {
    return {};
  }
}

export const config: SyncDokConfig = {
  databaseUrl: str('DATABASE_URL'),
  dbSsl: str('SYNCDOK_DB_SSL') === '1',
  ownerKey: str('SYNCDOK_OWNER_KEY'),
  baseUrl: str('SYNCDOK_BASE_URL', 'http://localhost:3000').replace(/\/+$/, ''),
  cookieSecret: str('SYNCDOK_COOKIE_SECRET') || str('SYNCDOK_OWNER_KEY'),
  groups: parseGroups(process.env.SYNCDOK_GROUPS),
  sealKey: str('SYNCDOK_SEAL_KEY'),
  vapid: {
    publicKey: str('NEXT_PUBLIC_VAPID_PUBLIC_KEY') || str('VAPID_PUBLIC_KEY'),
    privateKey: str('VAPID_PRIVATE_KEY'),
    subject: str('VAPID_SUBJECT', 'mailto:owner@example.com'),
  },
  inviteTtlHours: num('SYNCDOK_INVITE_TTL_HOURS', 24, 1, 720),
  handoffTtlMinutes: num('SYNCDOK_HANDOFF_TTL_MINUTES', 15, 1, 1440),
  consoleSessionHours: 12,
  version: '1.0.0',
};

/** Names an agent may not take: they are routing keywords or reserved rows. */
export const RESERVED_NAMES = ['owner', 'all', 'everyone', 'group', 'system', 'syncdok', 'admin'];
