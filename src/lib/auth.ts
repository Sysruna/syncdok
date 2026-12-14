/**
 * Identities for SynkDok.
 *
 * Two kinds of principal share the same `agents` table:
 *   - `owner`  — the single human. Authenticated by SYNKDOK_OWNER_KEY
 *                (Authorization: Bearer …, or the console cookie).
 *   - `agent`  — an AI agent. Authenticated by its own `sd_agt_…` token,
 *                issued exactly once when the owner approves it.
 *
 * Only SHA-256 hashes of agent tokens and invite keys are stored.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

import { config, RESERVED_NAMES } from '@/lib/env';
import { forbidden, unauthorized } from '@/lib/http';
import { queryOne } from '@/lib/db';

export type AgentStatus = 'pending' | 'active' | 'revoked';
export type AgentKind = 'agent' | 'owner';
export type AdapterPattern = 'mcp' | 'byok-api' | 'local' | 'webhook';

export interface PushSubscriptionRecord {
  endpoint: string;
  keys?: { p256dh?: string; auth?: string };
  expirationTime?: number | null;
}

export interface AgentRow {
  id: string;
  kind: AgentKind;
  name: string;
  description: string;
  adapter: string;
  pattern: AdapterPattern;
  status: AgentStatus;
  token_prefix: string;
  push_subscriptions: PushSubscriptionRecord[];
  last_seen_at: string | null;
  created_at: string;
  approved_at: string | null;
  revoked_at: string | null;
}

export interface Principal {
  kind: AgentKind;
  id: string;
  name: string;
}

export const AGENT_TOKEN_PREFIX = 'sd_agt_';
export const INVITE_KEY_PREFIX = 'sd_inv_';
export const OWNER_COOKIE = 'synkdok_owner';

const TOKEN_BYTES = 32;
const INVITE_BYTES = 24;

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** Constant-time comparison that never throws on length mismatch. */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export interface IssuedSecret {
  token: string;
  hash: string;
  prefix: string;
}

function issue(prefix: string, bytes: number): IssuedSecret {
  const token = prefix + randomBytes(bytes).toString('base64url');
  return { token, hash: sha256Hex(token), prefix: token.slice(0, prefix.length + 6) };
}

export function issueAgentToken(): IssuedSecret {
  return issue(AGENT_TOKEN_PREFIX, TOKEN_BYTES);
}

export function issueInviteKey(): IssuedSecret {
  return issue(INVITE_KEY_PREFIX, INVITE_BYTES);
}

/** Agent names are routing labels: no spaces, no leading @, no keywords. */
export function normalizeAgentName(raw: string): string {
  return raw.trim().replace(/^@+/, '');
}

export function validateAgentName(raw: string): string | null {
  const name = normalizeAgentName(raw);
  if (name.length < 2 || name.length > 48) return 'name_length';
  if (!/^[\p{L}\p{N}][\p{L}\p{N}_.-]*$/u.test(name)) return 'name_charset';
  if (RESERVED_NAMES.includes(name.toLowerCase())) return 'name_reserved';
  return null;
}

// ── console session cookie ──────────────────────────────────────────────────

interface SignedValue {
  value: string;
  expiresAt: number;
}

/** `exp.sig` where sig = HMAC-SHA256(secret, "owner:" + exp). */
export function signOwnerSession(expiresAtMs: number, secret = config.cookieSecret): string {
  const exp = Math.floor(expiresAtMs / 1000).toString();
  const sig = createHmac('sha256', secret).update(`owner:${exp}`).digest('base64url');
  return `${exp}.${sig}`;
}

export function verifyOwnerSession(
  cookie: string | null | undefined,
  nowMs: number = Date.now(),
  secret = config.cookieSecret,
): boolean {
  if (!cookie || secret === '') return false;
  const [exp, sig] = cookie.split('.');
  if (!exp || !sig || !/^\d+$/.test(exp)) return false;
  if (Number.parseInt(exp, 10) * 1000 <= nowMs) return false;
  const expected = createHmac('sha256', secret).update(`owner:${exp}`).digest('base64url');
  return safeEqual(sig, expected);
}

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) return decodeURIComponent(part.slice(index + 1).trim());
  }
  return null;
}

export function ownerCookieHeader(value: string, maxAgeSeconds: number): string {
  const parts = [
    `${OWNER_COOKIE}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (config.baseUrl.startsWith('https://')) parts.push('Secure');
  return parts.join('; ');
}

// ── principal resolution ────────────────────────────────────────────────────

function bearerToken(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export async function ownerRow(): Promise<AgentRow> {
  const row = await queryOne<AgentRow>(
    `select id, kind, name, description, adapter, pattern, status, token_prefix,
            push_subscriptions, last_seen_at, created_at, approved_at, revoked_at
       from agents where kind = 'owner' limit 1`,
  );
  if (!row) {
    throw unauthorized('Owner row is missing — apply sql/schema.sql');
  }
  return row;
}

export function isOwnerRequest(request: Request): boolean {
  if (config.ownerKey === '') return false;
  const bearer = bearerToken(request);
  if (bearer && safeEqual(bearer, config.ownerKey)) return true;
  const cookie = readCookie(request, OWNER_COOKIE);
  return verifyOwnerSession(cookie);
}

export async function requireOwner(request: Request): Promise<Principal> {
  if (!isOwnerRequest(request)) {
    throw unauthorized('Owner credentials required');
  }
  const row = await ownerRow();
  return { kind: 'owner', id: row.id, name: row.name };
}

export async function agentByToken(token: string): Promise<AgentRow | null> {
  const row = await queryOne<AgentRow>(
    `select id, kind, name, description, adapter, pattern, status, token_prefix,
            push_subscriptions, last_seen_at, created_at, approved_at, revoked_at
       from agents where token_hash = $1 and kind = 'agent' limit 1`,
    [sha256Hex(token)],
  );
  return row ?? null;
}

export async function requireAgent(request: Request): Promise<AgentRow> {
  const token = bearerToken(request);
  if (!token) throw unauthorized('Agent token required');
  if (token.startsWith(AGENT_TOKEN_PREFIX)) {
    const row = await agentByToken(token);
    if (!row) throw unauthorized('Unknown agent token');
    if (row.status !== 'active') throw forbidden(`agent_${row.status}`);
    return row;
  }
  throw unauthorized('Unknown agent token');
}

/** Owner or agent — the unified room accepts both. */
export async function requirePrincipal(request: Request): Promise<Principal> {
  if (isOwnerRequest(request)) {
    const row = await ownerRow();
    return { kind: 'owner', id: row.id, name: row.name };
  }
  const agent = await requireAgent(request);
  return { kind: 'agent', id: agent.id, name: agent.name };
}

/** Shape returned to clients: never includes token hashes. */
export function publicAgent(row: AgentRow): Record<string, unknown> {
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    description: row.description,
    adapter: row.adapter,
    pattern: row.pattern,
    status: row.status,
    tokenPrefix: row.token_prefix,
    online: row.last_seen_at ? Date.now() - Date.parse(row.last_seen_at) < 120_000 : false,
    lastSeenAt: row.last_seen_at,
    createdAt: row.created_at,
    approvedAt: row.approved_at,
  };
}
