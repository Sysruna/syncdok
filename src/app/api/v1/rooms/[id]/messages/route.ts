// SPDX-License-Identifier: Apache-2.0
import { handle, json, readJson, badRequest, notFound } from '@/lib/http';
import { getRoomRegistry } from '@/lib/rooms-v3';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await ctx.params;
    const msgs = getRoomRegistry().listMessages(id);
    if (!msgs) throw notFound('room_not_found');
    return json({ messages: msgs });
  });
}

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await ctx.params;
    const body = await readJson(request);
    const sender_id = String(body.sender_id || '').trim();
    const content = String(body.content || '');
    if (!sender_id || !content) throw badRequest('invalid_message', 'sender_id and content are required');
    const res = getRoomRegistry().postMessage(id, {
      sender_id,
      sender_kind: body.sender_kind === 'agent' ? 'agent' : body.sender_kind === 'human' ? 'human' : undefined,
      content,
      hop_count: typeof body.hop_count === 'number' ? body.hop_count : 0,
    });
    if (!res) throw notFound('room_not_found');
    return json(res, { status: 201 });
  });
}
