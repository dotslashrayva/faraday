import { redis } from "bun";
import Elysia from "elysia";

interface RoomMetadata {
  connected: string[];
  createdAt: number;
}

class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthError";
  }
}

export const authMiddleware = new Elysia({ name: "auth" })
  .error({ AuthError })
  .onError(({ code, set }) => {
    if (code === "AuthError") {
      set.status = 401;
      return { error: "Unauthorized" };
    }
  })
  .derive({ as: "scoped" }, async ({ query, cookie }) => {
    const roomId = query.roomId;
    const token = cookie["x-auth-token"].value as string | undefined;

    if (!roomId || !token) {
      throw new AuthError("Missing room id or token");
    }

    const raw = await redis.get(`meta:${roomId}`);
    const meta: RoomMetadata | null = raw ? JSON.parse(raw) : null;
    const connected = meta?.connected;

    if (!connected?.includes(token)) {
      throw new AuthError("Invalid Token");
    }

    return { auth: { roomId, token, connected } };
  });
