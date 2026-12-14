import { query, queryOne, withTransaction } from '@/lib/db';
import { badRequest, handle, json, notFound } from '@/lib/http';
import { requireAgent } from '@/lib/auth';
import { isUuid } from '@/lib/id';
import { effectiveStatus, pollDelayMs, viewForAgent, type HandoffRow } from '@/lib/handoff-state';
import { isSealed, openWithConfig } from '@/lib/seal';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const HANDOFF_COLUMNS = `id, agent_id, question, options, secret, status, response,
                         created_at, pushed_at, answered_at, consumed_at, expires_at`;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Read the answer exactly once.
 *
 * The row is locked, then the answer is handed back and cleared in the same
 * transaction, so two concurrent polls can never both receive it. This is the
 * burn in burn-after-reading.
 */
async function burnAnswer(
  handoffId: string,
  agentId: string,
): Promise<{ response: string | null; secret: boolean } | null> {
  return withTransaction(async (client) => {
    const picked = await client.query<{ response: string | null; secret: boolean }>(
      `select response, secret from handoffs
        where id = $1 and agent_id = $2 and status = 'answered'
        for update`,
      [handoffId, agentId],
    );
    if (picked.rows.length === 0) return null;
    await client.query(
      `update handoffs set status = 'consumed', response = null, consumed_at = now() where id = $1`,
      [handoffId],
    );
    return picked.rows[0];
  });
}

/**
 * Feature 4, step 2: the agent waits for the owner's answer. `?timeout=` seconds
 * (max 25) long-polls; the answer is returned once and then destroyed.
 */
export async function GET(request: Request): Promise<Response> {
  return handle(async () => {
    const agent = await requireAgent(request);
    const url = new URL(request.url);
    const id = url.searchParams.get('id') ?? '';
    if (!isUuid(id)) throw badRequest('id_invalid');

    const timeoutParam = Number.parseInt(url.searchParams.get('timeout') ?? '15', 10);
    const timeoutSeconds = Number.isFinite(timeoutParam) ? Math.min(Math.max(timeoutParam, 0), 25) : 15;
    const deadline = Date.now() + timeoutSeconds * 1000;

    for (let attempt = 0; ; attempt += 1) {
      const row = await queryOne<HandoffRow>(
        `select ${HANDOFF_COLUMNS} from handoffs where id = $1 and agent_id = $2`,
        [id, agent.id],
      );
      if (!row) throw notFound('handoff_not_found');

      const status = effectiveStatus(row);

      if (status === 'answered') {
        const burned = await burnAnswer(id, agent.id);
        if (!burned) continue; // another poller got there first
        let response = burned.response;
        if (burned.secret && response && isSealed(response)) {
          response = openWithConfig(response);
        }
        return json({
          ok: true,
          burned: true,
          handoff: viewForAgent({ ...row, status: 'consumed' }, new Date(), response),
        });
      }

      if (status === 'expired') {
        await query(
          `update handoffs set status = 'expired' where id = $1 and status = 'pending'`,
          [id],
        );
        return json({ ok: true, burned: false, handoff: viewForAgent({ ...row, status: 'expired' }) });
      }

      if (status !== 'pending') {
        return json({ ok: true, burned: false, handoff: viewForAgent({ ...row, status }) });
      }

      const delay = pollDelayMs(attempt);
      if (Date.now() + delay > deadline) {
        return json({ ok: true, burned: false, waiting: true, handoff: viewForAgent(row) });
      }
      await sleep(delay);
    }
  });
}
