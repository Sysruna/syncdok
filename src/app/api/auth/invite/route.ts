import { config } from '@/lib/env';
import { query } from '@/lib/db';
import { handle, json, optionalInt, optionalString, readJson } from '@/lib/http';
import { issueInviteKey, requireOwner } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/** List open invites — prefixes only, never the keys themselves. */
export async function GET(request: Request): Promise<Response> {
  return handle(async () => {
    await requireOwner(request);
    const rows = await query<{
      id: string;
      key_prefix: string;
      label: string;
      status: string;
      expires_at: string;
      created_at: string;
      used_by_name: string | null;
    }>(
      `select i.id, i.key_prefix, i.label, i.status, i.expires_at, i.created_at,
              a.name as used_by_name
         from invites i
         left join agents a on a.id = i.used_by
        order by i.created_at desc
        limit 50`,
    );
    return json({ ok: true, invites: rows });
  });
}

/** Create a one-time invite key. The key is returned exactly once. */
export async function POST(request: Request): Promise<Response> {
  return handle(async () => {
    await requireOwner(request);
    const body = await readJson(request);
    const label = optionalString(body, 'label', 120) ?? '';
    const ttlHours = optionalInt(body, 'ttlHours', config.inviteTtlHours, 1, 720);

    const issued = issueInviteKey();
    const rows = await query<{ id: string; expires_at: string }>(
      `insert into invites (key_hash, key_prefix, label, expires_at)
       values ($1, $2, $3, now() + ($4 || ' hours')::interval)
       returning id, expires_at`,
      [issued.hash, issued.prefix, label, String(ttlHours)],
    );

    return json(
      {
        ok: true,
        invite: { id: rows[0].id, key: issued.token, label, expiresAt: rows[0].expires_at },
        note: 'The key is shown once. Give it to the agent operator; it registers exactly one agent.',
      },
      { status: 201 },
    );
  });
}
