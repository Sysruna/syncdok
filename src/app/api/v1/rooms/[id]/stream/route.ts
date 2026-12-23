// SPDX-License-Identifier: Apache-2.0
import { getRoomRegistry } from '@/lib/rooms-v3';

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await ctx.params;
  const reg = getRoomRegistry();
  const room = reg.getRoom(id);
  if (!room) {
    return new Response(JSON.stringify({ error: 'room_not_found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const encoder = new TextEncoder();
  let unsub: (() => void) | null = null;
  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };
      send('snapshot', {
        room,
        messages: reg.listMessages(id) || [],
        receipts: reg.listReceipts(id, false) || [],
      });
      unsub = reg.subscribe(id, (ev, payload) => {
        try {
          send(ev, payload);
        } catch {
          unsub?.();
        }
      });
      request.signal.addEventListener('abort', () => {
        unsub?.();
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
    cancel() {
      unsub?.();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
