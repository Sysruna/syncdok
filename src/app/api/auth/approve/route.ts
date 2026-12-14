import { query } from '@/lib/db';
import { handle, json, notFound, readJson } from '@/lib/http';
import { issueAgentToken, requireOwner } from '@/lib/auth';
import { requireUuid } from '@/lib/id';

export const dynamic = 'force-dynamic';

/**
 * Step 2 of Invite & Approval Auth: the owner approves a pending agent. The
 * agent token is generated here and returned once — only its SHA-256 hash is
 * stored, so it can never be shown again.
 */
export async function POST(request: Request): Promise<Response> {
  return handle(async () => {
    await requireOwner(request);
    const body = await readJson(request);
    const agentId = requireUuid(body.agentId, 'agentId');
    const issued = issueAgentToken();

    const rows = await query<{ id: string; name: string; status: string; approved_at: string }>(
      `update agents
          set status = 'active', token_hash = $2, token_prefix = $3,
              approved_at = now(), revoked_at = null
        where id = $1 and kind = 'agent' and status = 'pending'
        returning id, name, status, approved_at`,
      [agentId, issued.hash, issued.prefix],
    );

    if (rows.length === 0) throw notFound('agent_not_pending');

    return json({
      ok: true,
      agent: rows[0],
      token: issued.token,
      note: 'This token is shown once. The agent must store it; revoke replaces it with nothing.',
    });
  });
}
