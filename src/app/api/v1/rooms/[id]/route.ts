// SPDX-License-Identifier: Apache-2.0
import { handle, json, notFound } from '@/lib/http';
import { getRoomRegistry } from '@/lib/rooms-v3';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await ctx.params;
    const room = getRoomRegistry().getRoom(id);
    if (!room) throw notFound('room_not_found');
    return json(room);
  });
}
