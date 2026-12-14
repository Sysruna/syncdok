/**
 * Handoff lifecycle, as pure functions.
 *
 *   pending ──(owner answers)──► answered ──(agent reads)──► consumed
 *      └──(deadline passes)────► expired
 *
 * "Consumed" is the burn: the stored answer is deleted in the same statement
 * that hands it to the agent, so it can never be read twice.
 */

export type HandoffStatus = 'pending' | 'answered' | 'expired' | 'consumed' | 'cancelled';

export interface HandoffRow {
  id: string;
  agent_id: string;
  question: string;
  options: string[];
  secret: boolean;
  status: HandoffStatus;
  response: string | null;
  created_at: string;
  pushed_at: string | null;
  answered_at: string | null;
  consumed_at: string | null;
  expires_at: string;
}

export interface HandoffView {
  id: string;
  question: string;
  options: string[];
  secret: boolean;
  status: HandoffStatus;
  createdAt: string;
  expiresAt: string;
  expiresInSeconds: number;
  answeredAt: string | null;
  response?: string | null;
}

export function effectiveStatus(row: Pick<HandoffRow, 'status' | 'expires_at'>, now: Date = new Date()): HandoffStatus {
  if (row.status === 'pending' && Date.parse(row.expires_at) <= now.getTime()) return 'expired';
  return row.status;
}

export function canAnswer(
  row: Pick<HandoffRow, 'status' | 'expires_at'>,
  now: Date = new Date(),
): boolean {
  return effectiveStatus(row, now) === 'pending';
}

export function viewForOwner(row: HandoffRow, now: Date = new Date()): HandoffView {
  const status = effectiveStatus(row, now);
  return {
    id: row.id,
    question: row.question,
    options: row.options ?? [],
    secret: row.secret,
    status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    expiresInSeconds: Math.max(0, Math.round((Date.parse(row.expires_at) - now.getTime()) / 1000)),
    answeredAt: row.answered_at,
    // A secret answer is only ever returned to the agent that asked for it.
    response: row.secret ? (row.response ? '[sealed]' : null) : row.response,
  };
}

export function viewForAgent(
  row: HandoffRow,
  now: Date = new Date(),
  plaintextResponse: string | null = null,
): HandoffView {
  return {
    id: row.id,
    question: row.question,
    options: row.options ?? [],
    secret: row.secret,
    status: effectiveStatus(row, now),
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    expiresInSeconds: Math.max(0, Math.round((Date.parse(row.expires_at) - now.getTime()) / 1000)),
    answeredAt: row.answered_at,
    response: plaintextResponse,
  };
}

/** Seconds to sleep between polls, growing gently to keep serverless calls cheap. */
export function pollDelayMs(attempt: number): number {
  return Math.min(1000 + attempt * 250, 3000);
}
