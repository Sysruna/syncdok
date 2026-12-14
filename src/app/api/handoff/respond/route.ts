import { query, withTransaction } from '@/lib/db';
import { conflict, handle, json, readJson, requireString } from '@/lib/http';
import { requireOwner } from '@/lib/auth';
import { requireUuid } from '@/lib/id';
import { sealConfigured, sealWithConfig } from '@/lib/seal';
import { unavailable } from '@/lib/http';

export const dynamic = 'force-dynamic';

/**
 * Feature 4, step 3: the owner answers. A `secret` answer is sealed with
 * AES-256-GCM before it touches the database and is destroyed when the agent
 * reads it.
 */
export async function POST(request: Request): Promise<Response> {
  return handle(async () => {
    await requireOwner(request);
    const body = await readJson(request);
    const id = requireUuid(body.id, 'id');
    const response = requireString(body, 'response', { min: 1, max: 4000 });

    const stored = await withTransaction(async (client) => {
      const picked = await client.query<{ secret: boolean; status: string; expires_at: string }>(
        `select secret, status, expires_at from handoffs where id = $1 for update`,
        [id],
      );
      if (picked.rows.length === 0) throw conflict('handoff_not_found');
      const row = picked.rows[0];
      if (row.status !== 'pending' || Date.parse(row.expires_at) <= Date.now()) {
        throw conflict('handoff_not_pending', 'This handoff already ended');
      }
      if (row.secret && !sealConfigured()) {
        throw unavailable('seal_key_missing', 'Set SYNCDOK_SEAL_KEY to answer secret handoffs');
      }
      const payload = row.secret ? sealWithConfig(response) : response;
      const updated = await client.query<{ id: string; status: string; answered_at: string }>(
        `update handoffs
            set status = 'answered', response = $2, answered_at = now()
          where id = $1
          returning id, status, answered_at`,
        [id, payload],
      );
      return updated.rows[0];
    });

    return json({ ok: true, handoff: stored });
  });
}
