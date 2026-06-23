# Faraday

A privacy-focused, self-destructing chat app for two people. Rooms are ephemeral, capped at exactly two participants, and expire automatically after 15 minutes — no accounts, no message history beyond the room's lifetime.

## Features

- **Anonymous identities** — each user gets a generated handle like `anonymous-wolf-x7k2p`, persisted locally in the browser.
- **Two-person rooms** — the first visitor creates a room, the second visitor to open the link joins it; a third visitor is turned away with a "room full" error.
- **Self-destructing rooms** — rooms live in Redis with a 15-minute TTL. A **DESTROY NOW** button also lets either participant end the room instantly for both sides.
- **Live messaging** — new messages and room destruction are pushed to connected clients over Server-Sent Events, no polling required for chat updates.
- **No accounts, no sign-up** — create a secure room with a single click.
- **Terminal-inspired UI** — monospace JetBrains Mono styling with a dark theme.

## Tech Stack

- **[Next.js](https://nextjs.org/)** (App Router) — frontend and routing. This project targets Next.js 16, where `middleware.ts` has been renamed to **`proxy.ts`** (same behavior, new name/file convention).
- **[Bun](https://bun.sh/)** — runtime, with native Redis support (`import { redis } from "bun"`)
- **[Elysia](https://elysiajs.com/)** — API layer, mounted under `/api` via a catch-all route handler
- **[Eden Treaty](https://elysiajs.com/eden/treaty/overview.html)** — end-to-end typed API client
- **[Redis](https://redis.io/)** — ephemeral room/message storage with TTL-based expiry and pub/sub for live updates
- **[TanStack Query](https://tanstack.com/query)** — client-side data fetching and mutations
- **[Zod](https://zod.dev/)** — request/event schema validation
- **[Tailwind CSS](https://tailwindcss.com/)** — styling
- **[nanoid](https://github.com/ai/nanoid)** — room ID, auth token, and username generation
- **[date-fns](https://date-fns.org/)** — message timestamp formatting

## Project Structure

```
src/
  proxy.ts                      # Next.js Proxy — issues/validates the per-room auth cookie, caps rooms at 2 connections
  app/
    layout.tsx                  # Root layout, fonts, metadata, providers
    page.tsx                    # Landing page — identity + create room
    globals.css                 # Tailwind + theme variables (light/dark)
    room/[roomId]/page.tsx      # Chat room UI — messages, TTL countdown, destroy button
    api/[[...route]]/
      route.ts                  # Elysia API: /api/room/* and /api/messages/*
      auth.ts                   # Elysia plugin: validates roomId + x-auth-token cookie against Redis
  components/
    providers.tsx                # TanStack Query client provider
  hooks/
    username.ts                  # Generates/persists the anonymous identity in localStorage
    messages.ts                  # useLiveMessages — subscribes to the SSE stream, patches the query cache
  lib/
    client.ts                    # Typed Eden Treaty API client
    types.ts                     # RoomMeta shape + getMeta() Redis helper
```

## How It Works

1. On first visit, `useUsername` generates an anonymous username (e.g. `anonymous-hawk-a1b2c`) and stores it in `localStorage` under the `chat_username` key.
2. Clicking **Create Secure Room** fires a mutation to `POST /api/room/create`, which creates a `meta:<roomId>` record in Redis (`{ connected: [], createdAt }`) with a 15-minute TTL and returns the new `roomId`. The client redirects to `/room/<roomId>`.
3. Visiting `/room/<roomId>` runs `proxy.ts` (Next's Proxy, the renamed Middleware):
   - If the room doesn't exist, redirect to `/?error=room-not-found`.
   - If the request already carries a cookie token that's in `meta.connected`, let it through unchanged.
   - Otherwise, if `meta.connected` already has 2 tokens, redirect to `/?error=room-full`.
   - Otherwise, mint a new token, set it as an `httpOnly`, `sameSite=strict` cookie (`x-auth-token`), and append it to `meta.connected` in Redis — this is what caps a room at two participants.
4. Inside the room, the client fetches the remaining TTL (`GET /api/room/ttl`) and message history (`GET /api/messages`) via TanStack Query, and opens an `EventSource` to `GET /api/messages/stream` (`useLiveMessages`) for real-time updates.
5. Every `/api/room/*` (except `create`) and `/api/messages/*` route runs through `authMiddleware` (`auth.ts`), which reads `roomId` from the query string and the `x-auth-token` cookie, and 401s unless that token is present in `meta.connected`.
6. Sending a message (`POST /api/messages`) `RPUSH`es it onto `messages:<roomId>`, refreshes that list's TTL to match the room's remaining TTL, and `PUBLISH`es it on `room:<roomId>` so live subscribers receive it instantly.
7. Destroying a room (`DELETE /api/room`, the **DESTROY NOW** button) deletes both `meta:<roomId>` and `messages:<roomId>` and `PUBLISH`es to `destroy:<roomId>`. Subscribed clients get a `destroy` SSE event, clear their cached messages, and are redirected to `/?destroyed=true`.

Room metadata and messages are stored as JSON strings (Redis stores strings only) and expire automatically once their TTL elapses. Note that a passive TTL expiry (i.e. nobody clicks Destroy) does not itself fire the `destroy` SSE event — a still-open tab will only discover the room is gone the next time it makes a request.

## Getting Started

### Prerequisites

- [Bun](https://bun.sh/) installed
- [Docker](https://www.docker.com/) (for running Redis locally)

### 1. Start Redis

```bash
docker run -d --name redis -p 6379:6379 redis
```

Common follow-up commands:

```bash
docker stop redis          # stop it
docker start redis         # start it again later
docker rm -f redis         # remove it completely
docker ps                  # confirm it's running
```

### 2. Install dependencies

```bash
bun install
bun add -d @types/bun      # Bun type declarations for editor support
```

Ensure `tsconfig.json` includes Bun types:

```json
{
  "compilerOptions": {
    "types": ["bun-types"]
  }
}
```

Restart your TS server after installing (VS Code: `Cmd/Ctrl+Shift+P` → "TypeScript: Restart TS Server").

### 3. Run the dev server

Next.js's shebang causes `bun run dev` to hand off to Node by default. Force Bun to execute it so `import { redis } from "bun"` resolves at runtime:

```json
{
  "scripts": {
    "dev": "bun --bun next dev"
  }
}
```

Or run ad hoc without editing `package.json`:

```bash
bun --bun run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Inspecting Redis Data

Open the Redis CLI:

```bash
docker exec -it redis redis-cli
```

Useful commands inside the prompt:

```bash
KEYS *                    # list all keys (dev only, avoid in prod)
GET meta:<roomId>         # get a specific room's metadata
LRANGE messages:<roomId> 0 -1   # list all messages in a room
TTL meta:<roomId>         # check remaining time-to-live (seconds)
TYPE meta:<roomId>        # check the value's data type
SCAN 0 MATCH meta:*       # safer pattern-based scan than KEYS
PING                      # health check, should reply PONG
FLUSHALL                  # wipe all keys (dev only!)
```

One-off commands without the interactive prompt:

```bash
docker exec -it redis redis-cli PING
docker exec -it redis redis-cli TTL meta:abc123
```

### Optional: Redis GUI

```bash
docker run -d --name redis-insight -p 5540:5540 redis/redisinsight:latest
# open http://localhost:5540, connect to localhost:6379
docker rm -f redis-insight
```

Open [http://localhost:5540](http://localhost:5540) and add a database. From **inside** the RedisInsight container, `localhost`/`127.0.0.1` refers to the container itself, not your Redis container — use `host.docker.internal:6379` as the host (macOS/Windows), e.g. `redis://default@host.docker.internal:6379`.

## Gotchas

- **Bun ships Redis natively** (`import { redis } from "bun"`) — no `bun add redis` needed, but only works when the code runs under the Bun runtime (see the dev script above).
- **Redis only stores strings** — objects must be `JSON.stringify`'d before `.set()` and `JSON.parse`'d after `.get()`.
- **Connection string matters** — if a request hangs for ~30s then 500s, verify you're hitting the right host:port (don't forget `:6379` when connecting manually).
- **`REDIS_URL` / `VALKEY_URL` env vars** silently override Bun's default `redis://localhost:6379` if set anywhere — check these if connections behave unexpectedly.
- **The API client and SSE stream are hardcoded to `localhost:3000`** (`src/lib/client.ts`, `src/hooks/messages.ts`) — both need updating if you run the dev server on a different host/port.
- **Middleware is now Proxy** — in this Next.js version, route-level interception code belongs in `src/proxy.ts`, not `src/middleware.ts`. Check `node_modules/next/dist/docs/` for other API differences before assuming your usual Next.js knowledge applies.

## Configuration

| Setting | Value | Location |
|---|---|---|
| Room TTL | 15 minutes | `ROOM_TTL_SECONDS` in `src/app/api/[[...route]]/route.ts` |
| Max participants per room | 2 | hardcoded in `src/proxy.ts` |
| Username storage key | `chat_username` | `STORAGE_KEY` in `src/hooks/username.ts` |
| Auth cookie name | `x-auth-token` | `src/proxy.ts`, `src/app/api/[[...route]]/auth.ts` |
| Redis default URL | `redis://localhost:6379` | Bun default (override via `REDIS_URL`) |
