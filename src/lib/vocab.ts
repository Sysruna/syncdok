/** Controlled vocabularies used by the API and the adapters. */
import type { AdapterPattern } from '@/lib/auth';
import { badRequest } from '@/lib/http';

export const MESSAGE_KINDS = ['chat', 'update', 'question', 'note'] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];

export const ADAPTER_PATTERNS: AdapterPattern[] = ['mcp', 'byok-api', 'local', 'webhook'];

export function normaliseMessageKind(raw: unknown): MessageKind {
  if (raw === undefined || raw === null || raw === '') return 'chat';
  if (typeof raw !== 'string') throw badRequest('kind_invalid');
  const value = raw.trim().toLowerCase();
  if ((MESSAGE_KINDS as readonly string[]).includes(value)) return value as MessageKind;
  throw badRequest('kind_invalid');
}

export function normalisePattern(raw: unknown): AdapterPattern {
  if (raw === undefined || raw === null || raw === '') return 'webhook';
  if (typeof raw !== 'string') throw badRequest('pattern_invalid');
  const value = raw.trim().toLowerCase();
  if ((ADAPTER_PATTERNS as string[]).includes(value)) return value as AdapterPattern;
  throw badRequest('pattern_invalid');
}
