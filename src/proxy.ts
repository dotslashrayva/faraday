import { redis } from "bun";
import { nanoid } from "nanoid";
import { NextRequest, NextResponse } from "next/server";
import { getMeta } from "./lib/types";

export default async function proxy(req: NextRequest) {
  const roomId = req.nextUrl.pathname.split("/").pop();

  if (!roomId) {
    return NextResponse.redirect(new URL("/", req.url));
  }

  const key = `meta:${roomId}`;
  const meta = await getMeta(roomId);

  if (!meta) {
    return NextResponse.redirect(new URL("/?error=room-not-found", req.url));
  }

  const existingToken = req.cookies.get("x-auth-token")?.value;

  if (existingToken && meta.connected.includes(existingToken)) {
    return NextResponse.next();
  }

  if (meta.connected.length >= 2) {
    return NextResponse.redirect(new URL("/?error=room-full", req.url));
  }

  const response = NextResponse.next();
  const token = nanoid();

  response.cookies.set("x-auth-token", token, {
    path: "/",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
  });

  meta.connected.push(token);

  const remaining = await redis.ttl(key);
  await redis.set(key, JSON.stringify(meta));
  if (remaining > 0) {
    await redis.expire(key, remaining);
  }

  return response;
}

export const config = {
  matcher: "/room/:path*",
};
