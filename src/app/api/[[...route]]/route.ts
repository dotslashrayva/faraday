import { redis } from "bun";
import { Elysia } from "elysia";
import { nanoid } from "nanoid";
import z from "zod";
import { authMiddleware } from "./auth";
import { RoomMeta } from "@/lib/types";

const ROOM_TTL_SECONDS = 15 * 60;

const messagePostSchema = {
  query: z.object({ roomId: z.string() }),
  body: z.object({
    sender: z.string().max(100),
    text: z.string().max(1000),
  }),
};

const messageStoreSchema = z.object({
  id: z.string(),
  sender: z.string(),
  text: z.string(),
  timestamp: z.number(),
  roomId: z.string(),
  token: z.string().optional(),
});

type MessageStore = z.infer<typeof messageStoreSchema>;

async function createNewRoom() {
  const roomId = nanoid();

  const key = `meta:${roomId}`;
  const meta: RoomMeta = {
    connected: [],
    createdAt: Date.now(),
  };

  const val = JSON.stringify(meta);

  await redis.set(key, val);
  await redis.expire(key, ROOM_TTL_SECONDS);

  return { roomId };
}

const messages = new Elysia({ prefix: "/messages" })
  .use(authMiddleware)
  .post(
    "/",
    async ({ body, auth }) => {
      const { sender, text } = body;
      const roomId = auth.roomId;
      const key = `meta:${roomId}`;

      const roomExists = await redis.exists(key);
      if (!roomExists) {
        throw new Error("Room does not exist");
      }

      const message: MessageStore = {
        id: nanoid(),
        sender,
        text,
        timestamp: Date.now(),
        roomId,
      };

      await redis.send("RPUSH", [
        `messages:${roomId}`,
        JSON.stringify({ ...message, token: auth.token }),
      ]);

      await redis.publish(`room:${roomId}`, JSON.stringify(message));

      const remaining = await redis.ttl(key);
      if (remaining > 0) {
        await redis.expire(`messages:${roomId}`, remaining);
      }
    },
    messagePostSchema,
  )
  .get(
    "/",
    async ({ auth }) => {
      const raw: string[] = await redis.send("LRANGE", [
        `messages:${auth.roomId}`,
        "0",
        "-1",
      ]);

      const messages = raw.map((item) => {
        const m = JSON.parse(item) as MessageStore;
        return {
          ...m,
          token: m.token === auth.token ? auth.token : undefined,
        };
      });

      return { messages };
    },
    { query: z.object({ roomId: z.string() }) },
  )
  .get(
    "/stream",
    async ({ auth, set }) => {
      set.headers["content-type"] = "text/event-stream";
      set.headers["cache-control"] = "no-cache";
      set.headers["connection"] = "keep-alive";

      const msgChannel = `room:${auth.roomId}`;
      const destroyChannel = `destroy:${auth.roomId}`;
      const sub = await redis.duplicate();
      const encoder = new TextEncoder();
      let ping: ReturnType<typeof setInterval>;

      const stream = new ReadableStream({
        async start(controller) {
          await sub.subscribe(msgChannel, (message: string) => {
            controller.enqueue(encoder.encode(`data: ${message}\n\n`));
          });

          await sub.subscribe(destroyChannel, (message: string) => {
            controller.enqueue(
              encoder.encode(`event: destroy\ndata: ${message}\n\n`),
            );
          });

          ping = setInterval(() => {
            controller.enqueue(encoder.encode(`: ping\n\n`));
          }, 15000);
        },
        async cancel() {
          clearInterval(ping);
          await sub.unsubscribe(msgChannel);
          await sub.unsubscribe(destroyChannel);
          sub.close();
        },
      });

      return stream;
    },
    { query: z.object({ roomId: z.string() }) },
  );

const rooms = new Elysia({ prefix: "/room" })
  .post("/create", createNewRoom)
  .use(authMiddleware)
  .get(
    "/ttl",
    async ({ auth }) => {
      const key = `meta:${auth.roomId}`;
      const roomTtl = await redis.ttl(key);
      return { ttl: roomTtl > 0 ? roomTtl : 0 };
    },
    {
      query: z.object({ roomId: z.string() }),
    },
  )
  .delete(
    "/",
    async ({ auth }) => {
      await Promise.all([
        redis.del(`meta:${auth.roomId}`),
        redis.del(`messages:${auth.roomId}`),
      ]);

      await redis.publish(
        `destroy:${auth.roomId}`,
        JSON.stringify({ isDestroyed: true }),
      );
    },
    {
      query: z.object({ roomId: z.string() }),
    },
  );

const app = new Elysia({ prefix: "/api" }).use(rooms).use(messages);

export const GET = app.fetch;
export const POST = app.fetch;
export const DELETE = app.fetch;
export type App = typeof app;
