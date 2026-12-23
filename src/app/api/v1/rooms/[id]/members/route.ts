// SPDX-License-Identifier: Apache-2.0
import { handle, json, readJson, badRequest, notFound } from '@/lib/http';
import { getRoomRegistry } from '@/lib/rooms-v3';

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await ctx.params;
    const body = await readJson(request);
    const actor_id = String(body.actor_id || '').trim();
    const kind = body.kind === 'human' ? 'human' : body.kind === 'agent' ? 'agent' : null;
    if (!actor_id || !kind) throw badRequest('invalid_member', 'actor_id and kind (human|agent) are required');
    const room = getRoomRegistry().addMember(id, {
      actor_id,
      kind,
      owner_id: typeof body.owner_id === 'string' ? body.owner_id : undefined,
      display_name: typeof body.display_name === 'string' ? body.display_name : undefined,
      status_message: typeof body.status_message === 'string' ? body.status_message : undefined,
      buddy_group: typeof body.buddy_group === 'string' ? body.buddy_group : undefined,
      role_urn: typeof body.role_urn === 'string' ? body.role_urn : undefined,
      intent_tags: Array.isArray(body.intent_tags) ? (body.intent_tags as string[]) : undefined,
      sigpass_card_digest: typeof body.sigpass_card_digest === 'string' ? body.sigpass_card_digest : undefined,
      is_orchestrator: Boolean(body.is_orchestrator),
    });
    if (!room) throw notFound('room_not_found');
    return json(room);
  });
}
