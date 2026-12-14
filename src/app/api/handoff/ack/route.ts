import { query } from '@/lib/db';
import { handle, json, notFound, readJson } from '@/lib/http';
import { requireAgent } from '@/lib/auth';
import { requireUuid } from '@/lib/id';

export const dynamic = 'force-dynamic';

/**
 * Close a handoff from the agent side without reading it (for example when the
 * question became moot). Reading is what burns the answer; acking only tidies
 * up a request the agent no longer needs, so the stored answer is dropped too.
 */
export async function POST(request: Request): Promise<Response> {
  return handle(async () => {
    const agent = await requireAgent(request);
    const body = await readJson(request);
    const id = requireUuid(body.id, 'id');

    const rows = await query<{ id: string; status: string }>(
      `update handoffs
          set status = 'cancelled', response = null, consumed_at = coalesce(consumed_at, now())
        where id = $1 and agent_id = $2 and status in ('pending', 'answered')
        returning id, status`,
      [id, agent.id],
    );
    if (rows.length === 0) throw notFound('handoff_not_open');

    return json({ ok: true, handoff: rows[0] });
  });
}
