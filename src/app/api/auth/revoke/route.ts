import { query } from '@/lib/db';
import { handle, json, notFound, readJson } from '@/lib/http';
import { requireOwner } from '@/lib/auth';
import { requireUuid } from '@/lib/id';

export const dynamic = 'force-dynamic';

/**
 * Revoke an agent: its token stops authenticating immediately and its pending
 * handoffs are cancelled. Revocation is reversible only by re-inviting.
 */
export async function POST(request: Request): Promise<Response> {
  return handle(async () => {
    await requireOwner(request);
    const body = await readJson(request);
    const agentId = requireUuid(body.agentId, 'agentId');

    const rows = await query<{ id: string; name: string; status: string; revoked_at: string }>(
      `update agents
          set status = 'revoked', token_hash = null, revoked_at = now()
        where id = $1 and kind = 'agent' and status in ('pending', 'active')
        returning id, name, status, revoked_at`,
      [agentId],
    );
    if (rows.length === 0) throw notFound('agent_not_active');

    await query(
      `update handoffs set status = 'cancelled', response = null
        where agent_id = $1 and status in ('pending', 'answered')`,
      [agentId],
    );

    return json({ ok: true, agent: rows[0] });
  });
}
