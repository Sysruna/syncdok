import { query } from '@/lib/db';
import { handle, json, readJson } from '@/lib/http';
import { requirePrincipal } from '@/lib/auth';
import { requireUuidArray } from '@/lib/id';

export const dynamic = 'force-dynamic';

/**
 * Acknowledge messages. Acking is the duplicate guard: a message is delivered
 * once, and every poller that sees it unacked may reply — so reply and ack in
 * the same adapter turn.
 */
export async function POST(request: Request): Promise<Response> {
  return handle(async () => {
    const principal = await requirePrincipal(request);
    const body = await readJson(request);
    const ids = requireUuidArray(body.ids, 'ids', 100);

    const rows = await query<{ id: string }>(
      `update messages
          set acked_by = array_append(acked_by, $1::uuid)
        where id = any($2::uuid[])
          and $1::uuid = any(deliver_to)
          and not ($1::uuid = any(acked_by))
        returning id`,
      [principal.id, ids],
    );

    const ackedIds = rows.map((row) => row.id);
    return json({
      ok: true,
      acked: ackedIds.length,
      ids: ackedIds,
      skipped: ids.filter((id) => !ackedIds.includes(id)),
    });
  });
}
