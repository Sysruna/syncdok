// SPDX-License-Identifier: Apache-2.0
import { handle, json, readJson, badRequest } from '@/lib/http';
import { getRoomRegistry, type RoomMemberV3, type RoomType, type RoutingMode, type CrossRoomPolicy } from '@/lib/rooms-v3';

export async function GET(): Promise<Response> {
  return handle(async () => json({ rooms: getRoomRegistry().listRooms() }));
}

export async function POST(request: Request): Promise<Response> {
  return handle(async () => {
    const body = await readJson(request);
    const owner_id = String(body.owner_id || '').trim();
    const members = Array.isArray(body.members) ? (body.members as RoomMemberV3[]) : [];
    if (!owner_id || members.length === 0) {
      throw badRequest('invalid_room', 'owner_id and non-empty members array are required');
    }
    const room = getRoomRegistry().createRoom({
      room_id: typeof body.room_id === 'string' ? body.room_id : undefined,
      type: (body.type as RoomType) || 'group',
      title: typeof body.title === 'string' ? body.title : undefined,
      owner_id,
      members,
      routing_mode: (body.routing_mode as RoutingMode) || 'orchestrator',
      max_agent_hops: typeof body.max_agent_hops === 'number' ? body.max_agent_hops : 3,
      max_responders: typeof body.max_responders === 'number' ? body.max_responders : 1,
      cross_room_policy: (body.cross_room_policy as CrossRoomPolicy) || 'owner_explicit_pull_allow',
    });
    return json(room, { status: 201 });
  });
}
