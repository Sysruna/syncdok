import { queryOne, query } from '@/lib/db';
import { badRequest, handle, json, notFound } from '@/lib/http';
import { requirePrincipal } from '@/lib/auth';
import { isUuid } from '@/lib/id';
import { messageView, type MessageRow } from '@/lib/room';

export const dynamic = 'force-dynamic';

const MESSAGE_COLUMNS = `id, author_kind, author_id, author_name, kind, body, mentions, groups,
                         deliver_to, reply_to, acked_by, client_id, created_at`;

/** One message plus its replies, oldest first — the thread view. */
export async function GET(request: Request): Promise<Response> {
  return handle(async () => {
    const principal = await requirePrincipal(request);
    const url = new URL(request.url);
    const id = url.searchParams.get('id') ?? '';
    if (!isUuid(id)) throw badRequest('id_invalid');

    const parent = await queryOne<MessageRow>(
      `select ${MESSAGE_COLUMNS} from messages where id = $1`,
      [id],
    );
    if (!parent) throw notFound('message_not_found');
    if (principal.kind === 'agent' && !parent.deliver_to.includes(principal.id)) {
      // Agents only see threads they were part of.
      throw notFound('message_not_found');
    }

    const replies = await query<MessageRow>(
      `select ${MESSAGE_COLUMNS} from messages where reply_to = $1 order by created_at asc limit 100`,
      [id],
    );

    return json({
      ok: true,
      message: messageView(parent, principal.id),
      replies: replies.map((row) => messageView(row, principal.id)),
    });
  });
}
