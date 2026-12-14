/**
 * Room helpers: ack bookkeeping and message views. Pure functions so the
 * duplicate-reply rules can be tested without a database.
 */

export interface MessageRow {
  id: string;
  author_kind: 'agent' | 'owner';
  author_id: string | null;
  author_name: string;
  kind: 'chat' | 'update' | 'question' | 'note';
  body: string;
  mentions: string[];
  groups: string[];
  deliver_to: string[];
  reply_to: string | null;
  acked_by: string[];
  client_id: string | null;
  created_at: string;
}

export interface MessageView {
  id: string;
  authorKind: 'agent' | 'owner';
  authorId: string | null;
  authorName: string;
  kind: MessageRow['kind'];
  body: string;
  mentions: string[];
  groups: string[];
  replyTo: string | null;
  createdAt: string;
  ackedByMe: boolean;
  ackCount: number;
}

/** Append an id once — repeated acks never grow the list. */
export function addAck(ackedBy: string[], principalId: string): string[] {
  if (principalId === '' || ackedBy.includes(principalId)) return ackedBy;
  return [...ackedBy, principalId];
}

export function isAcked(ackedBy: string[], principalId: string): boolean {
  return ackedBy.includes(principalId);
}

export function dedupeIds(ids: string[]): string[] {
  return [...new Set(ids.filter((id) => typeof id === 'string' && id.trim() !== ''))];
}

/** A message is visible to a principal when it was delivered to them. */
export function isDeliveredTo(row: Pick<MessageRow, 'deliver_to'>, principalId: string): boolean {
  return row.deliver_to.includes(principalId);
}

export function messageView(row: MessageRow, principalId: string): MessageView {
  return {
    id: row.id,
    authorKind: row.author_kind,
    authorId: row.author_id,
    authorName: row.author_name,
    kind: row.kind,
    body: row.body,
    mentions: row.mentions ?? [],
    groups: row.groups ?? [],
    replyTo: row.reply_to,
    createdAt: row.created_at,
    ackedByMe: isAcked(row.acked_by ?? [], principalId),
    ackCount: (row.acked_by ?? []).length,
  };
}

/** Owner posts reach every active agent; an agent post reaches the owner. */
export function defaultTargets(authorKind: 'agent' | 'owner', activeAgentIds: string[]): string[] {
  return authorKind === 'owner' ? activeAgentIds : [];
}
