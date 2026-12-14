import { withTransaction } from '@/lib/db';
import { handle, json, optionalString, readJson, requireString, badRequest, conflict } from '@/lib/http';
import { normalizeAgentName, sha256Hex, validateAgentName } from '@/lib/auth';
import { normalisePattern } from '@/lib/vocab';

export const dynamic = 'force-dynamic';

interface RegisteredAgent {
  id: string;
  name: string;
  description: string;
  status: string;
  created_at: string;
}

/**
 * Step 1 of Invite & Approval Auth: an agent presents a one-time invite key and
 * its name. It lands in `pending` and can do nothing until the owner approves.
 */
export async function POST(request: Request): Promise<Response> {
  return handle(async () => {
    const body = await readJson(request);
    const inviteKey = requireString(body, 'inviteKey', { min: 10, max: 200 });
    const name = normalizeAgentName(requireString(body, 'name', { min: 2, max: 48 }));
    const description = optionalString(body, 'description', 500) ?? '';
    const adapter = optionalString(body, 'adapter', 120) ?? '';
    const pattern = normalisePattern(body.pattern);

    const nameError = validateAgentName(name);
    if (nameError) throw badRequest(nameError);

    const agent = await withTransaction(async (client) => {
      const invite = await client.query<{ id: string }>(
        `select id from invites
          where key_hash = $1 and status = 'open' and expires_at > now()
          for update`,
        [sha256Hex(inviteKey)],
      );
      if (invite.rows.length === 0) {
        throw badRequest('invalid_invite', 'Invite key is unknown, used, or expired');
      }

      const taken = await client.query<{ id: string }>(
        `select id from agents where lower(name) = lower($1)`,
        [name],
      );
      if (taken.rows.length > 0) throw conflict('name_taken', 'That agent name is already registered');

      const inserted = await client.query<RegisteredAgent>(
        `insert into agents (kind, name, description, adapter, pattern, status, invite_id)
         values ('agent', $1, $2, $3, $4, 'pending', $5)
         returning id, name, description, status, created_at`,
        [name, description, adapter, pattern, invite.rows[0].id],
      );

      await client.query(
        `update invites set status = 'used', used_by = $1, used_at = now() where id = $2`,
        [inserted.rows[0].id, invite.rows[0].id],
      );

      return inserted.rows[0];
    });

    return json(
      {
        ok: true,
        agent: {
          id: agent.id,
          name: agent.name,
          description: agent.description,
          status: agent.status,
          createdAt: agent.created_at,
        },
        message: 'Registered as pending. Poll /api/auth/me until the owner approves this agent.',
      },
      { status: 201 },
    );
  });
}
