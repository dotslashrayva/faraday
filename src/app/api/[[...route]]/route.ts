import { redis } from "bun";
import { Elysia } from "elysia";
import { nanoid } from "nanoid";

const ROOM_TTL_SECONDS = 15 * 60;

async function createNewRoom() {
  const roomId = nanoid();

  const key = `meta:${roomId}`;
  const val = JSON.stringify({
    connected: [],
    createdAt: Date.now(),
  });

  await redis.set(key, val);
  await redis.expire(key, ROOM_TTL_SECONDS);

  return { roomId };
}

const rooms = new Elysia({ prefix: "/room" }).post("/create", createNewRoom);
const app = new Elysia({ prefix: "/api" }).use(rooms);

export const GET = app.fetch;
export const POST = app.fetch;
export type App = typeof app;
