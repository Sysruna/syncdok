import { config } from '@/lib/env';
import { query, queryOne } from '@/lib/db';
import { badRequest, handle, json, optionalString, readJson, requireString, stringArray } from '@/lib/http';
import { requirePrincipal } from '@/lib/auth';
import { isUuid } from '@/lib/id';
import {
  mentionLabels,
  mergeTokens,
  parseMentions,
  resolveTargets,
  tokenFromExplicit,
  type AgentRef,
  type MentionToken,
} from '@/lib/mentions';
import { defaultTargets, messageView, type MessageRow } from '@/lib/room';
import { normaliseMessageKind } from '@/lib/vocab';

export const dynamic = 'force-dynamic';

const MESSAGE_COLUMNS = `id, author_kind, author_id, author_name, kind, body, mentions, groups,
                         deliver_to, reply_to, acked_by, client_id, created_at`;

/**
 * Post to the unified room. `@name`, `@group:name` and `@all` are resolved at
 * send time into `deliver_to`, so receivers never re-parse history.
 *
 * An owner post with no mention reaches every active agent (one room); an
 * agent post with no mention reaches the owner only.
 */
export async function POST(request: Request): Promise<Response> {
  return handle(async () => {
    const principal = await requirePrincipal(request);
    const body = await readJson(request);

    const text = requireString(body, 'body', { min: 1, max: 8000 });
    const kind = normaliseMessageKind(body.kind);
    const clientId = optionalString(body, 'clientId', 80) ?? null;
    const replyToRaw = optionalString(body, 'replyTo', 64) ?? null;
    if (replyToRaw !== null && !isUuid(replyToRaw)) throw badRequest('replyTo_invalid');
    const replyTo = replyToRaw;

    const explicit = stringArray(body, 'mentions', 20)
      .map(tokenFromExplicit)
      .filter((token): token is MentionToken => token !== null);
    const tokens = mergeTokens(parseMentions(text), explicit);

    const activeAgents = await query<AgentRef>(
      `select id, name, status from agents where kind = 'agent' and status = 'active'`,
    );
    const resolved = resolveTargets(tokens, activeAgents, config.groups);

    const deliverTo =
      resolved.agentIds.length > 0
        ? resolved.agentIds
        : tokens.length > 0
          ? []
          : defaultTargets(principal.kind, activeAgents.map((agent) => agent.id));

    if (replyTo) {
      const parent = await queryOne<{ id: string }>(`select id from messages where id = $1`, [replyTo]);
      if (!parent) throw badRequest('replyTo_not_found');
    }

    const insert = async (): Promise<MessageRow> => {
      const rows = await query<MessageRow>(
        `insert into messages
           (author_kind, author_id, author_name, kind, body, mentions, groups, deliver_to, reply_to, client_id)
         values ($1, $2, $3, $4, $5, $6, $7, $8::uuid[], $9, $10)
         returning ${MESSAGE_COLUMNS}`,
        [
          principal.kind,
          principal.id,
          principal.name,
          kind,
          text,
          mentionLabels(tokens),
          resolved.groups,
          deliverTo,
          replyTo,
          clientId,
        ],
      );
      return rows[0];
    };

    let duplicate = false;
    let row: MessageRow;
    try {
      row = await insert();
    } catch (error) {
      // A retried send with the same clientId returns the original message.
      if ((error as { code?: string }).code === '23505' && clientId) {
        const existing = await queryOne<MessageRow>(
          `select ${MESSAGE_COLUMNS} from messages where author_id = $1 and client_id = $2`,
          [principal.id, clientId],
        );
        if (!existing) throw error;
        row = existing;
        duplicate = true;
      } else {
        throw error;
      }
    }

    return json(
      {
        ok: true,
        duplicate,
        message: messageView(row, principal.id),
        deliveredTo: resolved.agentNames,
        groups: resolved.groups,
        unresolvedMentions: resolved.unresolved,
      },
      { status: duplicate ? 200 : 201 },
    );
  });
}
