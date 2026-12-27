# Krikbuzz Live Backend

Standalone Node.js (ESM) + Express + native WebSocket (`ws`) backend with bcrypt/JWT authentication, always-live T20 ball simulation, over-run predictions, moderated fan chat, and grounded Gemini Q&A.

## Quick Start (Local or Render)

```bash
cd backend
npm install
cp .env.example .env   # Add GEMINI_API_KEY
npm start
```

Persistence uses an in-memory store with atomic auto-saving JSON snapshots in `data/db.json` (zero external database required).

## Environment Variables

- `PORT` — HTTP & WebSocket port (defaults to `3001`, automatically set by Render).
- `GEMINI_API_KEY` — Enables Gemini non-blocking commentary, AI chat moderation, and `/ask` grounded Q&A.
- `GEMINI_MODEL` — Optional model override (defaults to `gemini-2.5-flash`).
- `JWT_SECRET` — Set a strong random secret (16+ chars) in production so tokens remain valid across restarts. If omitted, an ephemeral secret is generated per boot.
- `CORS_ORIGINS` — Comma-separated allowed browser origins.
- `DATA_DIR` — Optional path for `db.json` (defaults to `./data`).
- `SIMULATION_INTERVAL_MS` — Ball cadence in ms (defaults to `3000`).

## Seeded Accounts

- Admin: `admin@krikbuzz.live` / `Admin@123` (`role: "admin"`)
- Fan: `fan@krikbuzz.live` / `Fan@123` (`role: "fan"`)

## Architecture Overview (Interview Summary)

- `server.js` — Express app, CORS allowlist, HTTP server, WS attachment, simulator startup, graceful shutdown.
- `src/store.js` — In-memory state + atomic write-then-rename `data/db.json` persistence, preserving monotonic `seq` across match cycles.
- `src/ws.js` — Native `ws` server at `/ws?matchId=<id>&since=<seq>`. Replays all missed balls (`seq > since`) ascending before subscribing socket to live fanout; 25s ping/pong heartbeat keeps 50+ connections healthy.
- `src/simulator.js` — Generates 1 weighted T20 delivery every 3s forever (1st → 2nd innings → fresh loop). Broadcasts ball first, then fires async Gemini commentary with a 1.5s timeout fallback (`type: "commentary"`).
- `src/scoring.js` — Legal-ball overs formatting (`3.4`), run rate, batsman/bowler aggregates, prediction bucket scoring (`10` exact, `3` adjacent).
- `src/moderation.js` — Sliding-window rate limiter (`5` messages / `10s` per user -> HTTP `429`) + fast regex fallback filter.
- `src/gemini.js` — Server-side `@google/genai` Interactions API client (`store: false`) for commentary, structured JSON chat moderation (`422` on abusive messages), and strictly grounded `/ask` Q&A.
