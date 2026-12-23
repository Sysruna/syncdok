// SPDX-License-Identifier: Apache-2.0
import { handle, json, readJson, badRequest, notFound } from '@/lib/http';
import { getRoomRegistry, type ReceiptState } from '@/lib/rooms-v3';

const VALID_STATES = new Set<ReceiptState>([
  'offline', 'idle', 'delivered', 'context_loaded', 'executing', 'awaiting_approval', 'typing',
]);

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await ctx.params;
    const url = new URL(request.url);
    const isOwner = url.searchParams.get('view') === 'owner';
    const receipts = getRoomRegistry().listReceipts(id, isOwner);
    if (!receipts) throw notFound('room_not_found');
    return json({ receipts });
  });
}

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await ctx.params;
    const body = await readJson(request);
    const actor_id = String(body.actor_id || '').trim();
    const state = String(body.state || '') as ReceiptState;
    const seq = typeof body.seq === 'number' ? body.seq : Number(body.last_read_seq ?? body.last_delivered_seq ?? 0);
    if (!actor_id || !VALID_STATES.has(state)) {
      throw badRequest('invalid_receipt', 'actor_id and valid state are required');
    }
    const updated = getRoomRegistry().updateReceipt(id, {
      actor_id,
      seq,
      state,
      active_task_id: typeof body.active_task_id === 'string' || body.active_task_id === null ? body.active_task_id : undefined,
    });
    if (!updated) throw notFound('room_not_found');
    return json(updated);
  });
}
