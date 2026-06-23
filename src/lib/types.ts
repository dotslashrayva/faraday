import { redis } from "bun";

export interface RoomMeta {
  connected: string[];
  createdAt: number;
}

export async function getMeta(roomId: string): Promise<RoomMeta | null> {
  const raw = await redis.get(`meta:${roomId}`);
  return raw ? (JSON.parse(raw) as RoomMeta) : null;
}
