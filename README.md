# Faraday

A privacy-focused, self-destructing chat application. Rooms are ephemeral and expire automatically after 15 minutes, and users are assigned anonymous, randomly-generated identities.

## Features

- **Anonymous identities** — each user gets a generated handle like `anonymous-wolf-x7k2p`, persisted locally in the browser.
- **Self-destructing rooms** — chat rooms live in Redis with a 15-minute TTL and disappear automatically.
- **No accounts, no sign-up** — create a secure room with a single click.
- **Terminal-inspired UI** — monospace JetBrains Mono styling with a dark theme.

## Tech Stack

- **[Next.js](https://nextjs.org/)** (App Router) — frontend and routing
- **[Bun](https://bun.sh/)** — runtime, with native Redis support (`import { redis } from "bun"`)
- **[Elysia](https://elysiajs.com/)** — API layer, mounted under `/api`
- **[Redis](https://redis.io/)** — ephemeral room storage with TTL-based expiry
- **[TanStack Query](https://tanstack.com/query)** — client-side data fetching and mutations
- **[Tailwind CSS](https://tailwindcss.com/)** — styling
- **[nanoid](https://github.com/ai/nanoid)** — ID and username generation

## Project Structure

```
app/
  globals.css        # Tailwind + theme variables (light/dark)
  layout.tsx         # Root layout, fonts, metadata, providers
  page.tsx           # Landing page — identity + create room
  api/
    route.ts         # Elysia API: POST /api/room/create
components/
  providers.tsx      # TanStack Query client provider
lib/
  client.ts          # Typed API client (referenced by page.tsx)
```

## How It Works

1. On first visit, the client generates an anonymous username (e.g. `anonymous-hawk-a1b2c`) and stores it in `localStorage` under the `chat_username` key.
2. Clicking **Create Secure Room** fires a mutation to `POST /api/room/create`.
3. The Elysia handler creates a room record in Redis at key `meta:<roomId>` containing `{ connected: [], createdAt }`, sets a 15-minute TTL, and returns the `roomId`.
4. The client redirects to `/room/<roomId>`.

Room metadata is stored as a JSON string (Redis stores strings only) and expires automatically once the TTL elapses.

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
GET meta:<roomId>         # get a specific key's value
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

## Gotchas

- **Bun ships Redis natively** (`import { redis } from "bun"`) — no `bun add redis` needed, but only works when the code runs under the Bun runtime (see the dev script above).
- **Redis only stores strings** — objects must be `JSON.stringify`'d before `.set()` and `JSON.parse`'d after `.get()`.
- **Connection string matters** — if a request hangs for ~30s then 500s, verify you're hitting the right host:port (don't forget `:6379` when connecting manually).
- **`REDIS_URL` / `VALKEY_URL` env vars** silently override Bun's default `redis://localhost:6379` if set anywhere — check these if connections behave unexpectedly.

## Configuration

| Setting | Value | Location |
|---|---|---|
| Room TTL | 15 minutes | `ROOM_TTL_SECONDS` in `route.ts` |
| Username storage key | `chat_username` | `STORAGE_KEY` in `page.tsx` |
| Redis default URL | `redis://localhost:6379` | Bun default (override via `REDIS_URL`) |
