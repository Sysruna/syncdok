import { query } from '@/lib/db';
import { handle, json } from '@/lib/http';
import { publicAgent, requireOwner, type AgentRow } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * List registered agents. The console uses `?status=pending` for the approval
 * queue; tokens are never included, only their display prefix.
 */
export async function GET(request: Request): Promise<Response> {
  return handle(async () => {
    await requireOwner(request);
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const filter = status && ['pending', 'active', 'revoked'].includes(status) ? status : null;

    const rows = await query<AgentRow>(
      `select id, kind, name, description, adapter, pattern, status, token_prefix,
              push_subscriptions, last_seen_at, created_at, approved_at, revoked_at
         from agents
        where kind = 'agent' and ($1::text is null or status = $1::text)
        order by created_at desc
        limit 200`,
      [filter],
    );

    return json({ ok: true, agents: rows.map(publicAgent) });
  });
}
