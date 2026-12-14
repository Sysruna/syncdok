import { query } from '@/lib/db';
import { handle, json } from '@/lib/http';
import { requireOwner } from '@/lib/auth';
import { viewForOwner, type HandoffRow } from '@/lib/handoff-state';

export const dynamic = 'force-dynamic';

const HANDOFF_COLUMNS = `id, agent_id, question, options, secret, status, response,
                         created_at, pushed_at, answered_at, consumed_at, expires_at`;

/** The owner's inbox of handoff requests, newest first. */
export async function GET(request: Request): Promise<Response> {
  return handle(async () => {
    await requireOwner(request);
    const url = new URL(request.url);
    const status = url.searchParams.get('status') ?? 'open';
    const limitParam = Number.parseInt(url.searchParams.get('limit') ?? '50', 10);
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 200) : 50;

    const rows = await query<HandoffRow & { agent_name: string }>(
      `select h.id, h.agent_id, h.question, h.options, h.secret, h.status, h.response,
              h.created_at, h.pushed_at, h.answered_at, h.consumed_at, h.expires_at,
              a.name as agent_name
         from handoffs h
         join agents a on a.id = h.agent_id
        where ($1::text = 'all' or h.status = $1::text or ($1::text = 'open' and h.status in ('pending','answered')))
        order by h.created_at desc
        limit $2`,
      [['open', 'pending', 'answered', 'all', 'consumed', 'expired', 'cancelled'].includes(status) ? status : 'open', limit],
    );

    const now = new Date();
    return json({
      ok: true,
      handoffs: rows.map((row) => ({ ...viewForOwner(row, now), agentName: row.agent_name })),
    });
  });
}
