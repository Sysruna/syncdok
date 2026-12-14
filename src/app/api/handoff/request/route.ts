import { config } from '@/lib/env';
import { query } from '@/lib/db';
import {
  handle,
  json,
  optionalBoolean,
  optionalInt,
  readJson,
  requireString,
  stringArray,
  unavailable,
} from '@/lib/http';
import { ownerRow, requireAgent } from '@/lib/auth';
import { sealConfigured } from '@/lib/seal';
import { viewForAgent, type HandoffRow } from '@/lib/handoff-state';
import { sendHandoffPush } from '@/lib/push';

export const dynamic = 'force-dynamic';

const HANDOFF_COLUMNS = `id, agent_id, question, options, secret, status, response,
                         created_at, pushed_at, answered_at, consumed_at, expires_at`;

/**
 * Feature 4, step 1: an agent asks the owner something and gets a Web Push
 * notification to the owner's devices. The agent then polls
 * `GET /api/handoff/wait?id=…` for the answer.
 */
export async function POST(request: Request): Promise<Response> {
  return handle(async () => {
    const agent = await requireAgent(request);
    const body = await readJson(request);

    const question = requireString(body, 'question', { min: 3, max: 2000 });
    const options = stringArray(body, 'options', 10).map((option) => option.slice(0, 160));
    const secret = optionalBoolean(body, 'secret', false);
    const ttlMinutes = optionalInt(body, 'ttlMinutes', config.handoffTtlMinutes, 1, 1440);

    if (secret && !sealConfigured()) {
      throw unavailable('seal_key_missing', 'Secret handoffs need SYNKDOK_SEAL_KEY on the server');
    }

    const rows = await query<HandoffRow>(
      `insert into handoffs (agent_id, question, options, secret, expires_at)
       values ($1, $2, $3::text[], $4, now() + ($5 || ' minutes')::interval)
       returning ${HANDOFF_COLUMNS}`,
      [agent.id, question, options, secret, String(ttlMinutes)],
    );
    const handoff = rows[0];

    const owner = await ownerRow();
    const { result, deadEndpoints } = await sendHandoffPush(owner.push_subscriptions ?? [], {
      handoffId: handoff.id,
      agentName: agent.name,
      question,
      secret,
      expiresAt: handoff.expires_at,
    });

    if (deadEndpoints.length > 0) {
      await query(
        `update agents
            set push_subscriptions = coalesce(
                  (select jsonb_agg(item) from jsonb_array_elements(push_subscriptions) item
                    where item ->> 'endpoint' <> all ($2::text[])),
                  '[]'::jsonb)
          where id = $1`,
        [owner.id, deadEndpoints],
      );
    }
    if (result.sent > 0) {
      await query(`update handoffs set pushed_at = now() where id = $1`, [handoff.id]);
    }

    return json(
      {
        ok: true,
        handoff: viewForAgent(handoff),
        push: result,
        next: `GET /api/handoff/wait?id=${handoff.id}`,
      },
      { status: 201 },
    );
  });
}
