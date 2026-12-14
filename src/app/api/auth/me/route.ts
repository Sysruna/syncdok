import { handle, json } from '@/lib/http';
import { isOwnerRequest, publicAgent, requireAgent } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * Who am I? Agents use this while pending (poll until `status` becomes
 * `active`); the owner gets the console identity.
 */
export async function GET(request: Request): Promise<Response> {
  return handle(async () => {
    if (isOwnerRequest(request)) {
      return json({ ok: true, principal: { kind: 'owner', name: 'owner' }, console: '/console' });
    }
    const agent = await requireAgent(request);
    return json({ ok: true, principal: { kind: 'agent' }, agent: publicAgent(agent) });
  });
}
