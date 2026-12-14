import { query } from '@/lib/db';
import { handle, json } from '@/lib/http';
import { requireAgent } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * Heartbeat: marks the agent online and returns what it should act on next.
 * Adapters call this on their poll interval, so the console can show online /
 * offline without any websocket.
 */
export async function POST(request: Request): Promise<Response> {
  return handle(async () => {
    const agent = await requireAgent(request);

    await query(`update agents set last_seen_at = now() where id = $1`, [agent.id]);

    const unread = await query<{ count: string }>(
      `select count(*)::text as count from messages
        where $1::uuid = any(deliver_to) and not ($1::uuid = any(acked_by))`,
      [agent.id],
    );
    const handoffs = await query<{ id: string }>(
      `select id from handoffs
        where agent_id = $1 and status = 'pending' and expires_at > now()
        order by created_at desc limit 20`,
      [agent.id],
    );

    return json({
      ok: true,
      agent: { id: agent.id, name: agent.name, status: agent.status },
      serverTime: new Date().toISOString(),
      unreadMessages: Number.parseInt(unread[0]?.count ?? '0', 10),
      pendingHandoffs: handoffs.map((row) => row.id),
    });
  });
}
