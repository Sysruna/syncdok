import { query } from '@/lib/db';
import { handle, json } from '@/lib/http';
import { requirePrincipal } from '@/lib/auth';
import { messageView, type MessageRow } from '@/lib/room';

export const dynamic = 'force-dynamic';

const MESSAGE_COLUMNS = `id, author_kind, author_id, author_name, kind, body, mentions, groups,
                         deliver_to, reply_to, acked_by, client_id, created_at`;

/**
 * Read the room. Agents see only messages delivered to them; the owner sees
 * everything. `?unacked=1` filters to messages this principal has not acked,
 * which is what a polling adapter uses to avoid replying twice.
 */
export async function GET(request: Request): Promise<Response> {
  return handle(async () => {
    const principal = await requirePrincipal(request);
    const url = new URL(request.url);
    const unacked = url.searchParams.get('unacked') === '1';
    const limitParam = Number.parseInt(url.searchParams.get('limit') ?? '50', 10);
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 200) : 50;

    const params: unknown[] = [];
    const filters: string[] = [];
    const placeholder = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (principal.kind === 'agent') {
      filters.push(`${placeholder(principal.id)}::uuid = any(deliver_to)`);
    }
    if (unacked) {
      filters.push(`not (${placeholder(principal.id)}::uuid = any(acked_by))`);
    }

    const limitPlaceholder = placeholder(limit + 1);
    const where = filters.length > 0 ? `where ${filters.join(' and ')}` : '';
    const rows = await query<MessageRow>(
      `select ${MESSAGE_COLUMNS} from messages ${where}
        order by created_at desc limit ${limitPlaceholder}`,
      params,
    );

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;

    const counts = await query<{ total: string; unacked: string }>(
      principal.kind === 'agent'
        ? `select count(*)::text as total,
                  count(*) filter (where not ($1::uuid = any(acked_by)))::text as unacked
             from messages where $1::uuid = any(deliver_to)`
        : `select count(*)::text as total,
                  count(*) filter (where not ($1::uuid = any(acked_by)))::text as unacked
             from messages`,
      [principal.id],
    );

    return json({
      ok: true,
      principal: { kind: principal.kind, name: principal.name },
      messages: page.map((row) => messageView(row, principal.id)),
      hasMore,
      counts: {
        total: Number.parseInt(counts[0]?.total ?? '0', 10),
        unacked: Number.parseInt(counts[0]?.unacked ?? '0', 10),
      },
    });
  });
}
