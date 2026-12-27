# Krikbuzz Live

**Krikbuzz Live** is a real-time cricket live scoring, prediction, moderated fan chat, and grounded AI Q&A web application built for live coding competition evaluation (India AI Open Round 2).  
An always-live Node.js + Express + native WebSocket (`ws`) backend simulates T20 deliveries every 3 seconds with monotonic `seq` replay so reconnecting fans never miss a ball.  
A mobile-first dark/cricket-green React + Vite + Tailwind CSS client streams live scores, handles over-run predictions, enforces chat moderation/rate limits, and answers match questions strictly from stored data via Gemini.

---

## Repository Structure

```text
.
├── backend/              # Standalone Express + ws + Gemini API backend (Render-ready)
│   ├── src/              # Modular config, store, auth, scoring, moderation, gemini, ws, simulator, routes
│   ├── server.js         # Backend entrypoint (default port 3001)
│   ├── package.json
│   └── .env.example
├── frontend/             # Standalone mobile-first React + Vite + Tailwind client (Vercel-ready)
│   ├── src/              # App.jsx, useMatchStream.js, ScoreboardHeader, tabs, AuthModal
│   ├── package.json
│   └── .env.example
├── server.ts             # Unified dev/preview runner mounting backend/ + Vite on port 3000
├── README.md
└── ARCHITECTURE.md
```

---

## Local Setup

### Option A: Run Backend and Frontend Separately (Production Topology)

**1. Start the backend (`http://localhost:3001`)**

```bash
cd backend
npm install
cp .env.example .env      # Add your GEMINI_API_KEY
npm start
```

Persistence runs in-memory with atomic auto-saving JSON snapshots in `backend/data/db.json` (zero external database required).

**2. Start the frontend (`http://localhost:5173`)**

```bash
cd frontend
npm install
cp .env.example .env      # Point VITE_API_URL & VITE_WS_URL to http/ws://localhost:3001
npm run dev
```

### Option B: Unified Full-Stack Preview (Single Port `3000`)

```bash
npm install
npm run dev               # Runs server.ts (Express + /ws + Vite middleware on port 3000)
```

---

## Environment Variables (`.env.example` Reference)

### `backend/.env.example`

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `PORT` | No | `3001` | HTTP & WebSocket server port (auto-injected by Render). |
| `GEMINI_API_KEY` | Yes (for AI) | — | Server-side key for Gemini commentary, chat moderation, and `/ask` Q&A. |
| `GEMINI_MODEL` | No | `gemini-2.5-flash` | Optional Gemini model override. |
| `CORS_ORIGINS` | No | `http://localhost:3000,http://localhost:5173` | Comma-separated allowlist of permitted browser origins. |
| `DATA_DIR` | No | `./data` | Directory holding `db.json` persistence file. |
| `SIMULATION_INTERVAL_MS` | No | `3000` | Cadence of the always-live ball simulator in milliseconds. |

*Note on `JWT_SECRET`:* Set a strong random `JWT_SECRET` (16+ chars) in production environment settings so issued tokens survive restarts. If omitted, `backend/src/config.js` generates an ephemeral `crypto.randomBytes(32)` secret per boot.

### `frontend/.env.example`

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `VITE_API_URL` | No | current browser origin | Base HTTP URL of the backend (e.g., `https://your-backend.onrender.com`). |
| `VITE_WS_URL` | No | derived `ws(s)://` host | Base WebSocket URL of the backend (e.g., `wss://your-backend.onrender.com`). |

---

## Seeded Test Logins

| Role | Email | Password | Capabilities |
| --- | --- | --- | --- |
| **Fan** | `fan@krikbuzz.live` | `Fan@123` | View live feed, submit over predictions, chat (`422`/`429` enforced), ask AI. |
| **Admin** | `admin@krikbuzz.live` | `Admin@123` | All fan capabilities plus **Simulate Ball** (`POST /api/matches/demo/simulate`). |

*Security note:* On the client, the Bearer JWT is intentionally held in React memory (`useState`) rather than `localStorage` to reduce token exposure risk during sessions.

---

## API Contract Quick Reference

| Method & Path | Auth | Behavior |
| --- | --- | --- |
| `GET /api/health` | Public | `{ "status": "ok" }` |
| `POST /api/auth/signup` | Public | Creates `"fan"` user, returns `{ token, user }` |
| `POST /api/auth/login` | Public | Verifies bcrypt hash, returns `{ token, user }` |
| `GET /api/matches` | Public | Array of matches (always includes active `id: "demo"`) |
| `GET /api/matches/:id/balls?since=<seq>` | Public | `{ balls: [...] }` sorted ascending with `seq > since` |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Replays missed balls ascending, then streams live events |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }`; `400` started over, `409` duplicate |
| `GET /api/matches/:id/leaderboard` | Public | Sorted `[{ userId, name, points, correctCount }]` |
| `POST /api/matches/:id/chat` | Bearer | `5 / 10s` rate limit (`429`), regex + Gemini moderation (`422`) |
| `POST /api/matches/:id/ask` | Public | `{ question }` -> `{ answer }` strictly grounded in match JSON |
| `POST /api/matches/:id/simulate` | Admin | Immediately bowls next ball (`403` for fan) |

---

## Honest Feature Status Checklist

### Mandatory Milestones (M1–M7)
- [x] **M1 — Core API & Always-Live Simulator**: `/api/health`, `/api/matches`, legal-ball scorecard math, continuous 3-second T20 loop across 1st → 2nd innings → fresh showcase.
- [x] **M2 — Auth & RBAC**: `bcryptjs` password hashing, JWT Bearer middleware, seeded admin/fan users, self-signup restricted to `"fan"`, `403` enforcement on `/simulate`.
- [x] **M3 — Reliable WebSocket Replay**: Native `ws` server replays `seq > since` ascending before live fanout; client tracks `lastSeq`, reconnects with exponential backoff, deduplicates by `seq`, verified with 50 concurrent open sockets.
- [x] **M4 — Over-Run Predictions & Leaderboard**: Buckets `"0-5"`, `"6-10"`, `"11+"`, rejects started overs (`400`) and duplicates (`409`), auto-scores `10` pts exact / `3` pts adjacent on over end.
- [x] **M5 — Moderated Fan Chat**: Sliding-window per-user rate limit (`5` msgs / `10s` → `429`), regex fallback + Gemini JSON classification (`422` block), live WS broadcast.
- [x] **M6(a) — Non-Blocking AI Commentary**: Ball broadcasts immediately; async Gemini call (`1.5s` timeout fallback) patches live clients via `{ type: "commentary", seq, commentary }`.
- [x] **M6(b) — Grounded Match Q&A**: `/ask` injects only stored match JSON with strict refusal system instruction for off-match questions.
- [x] **M7 — Mobile-First Responsive UI**: Dark/cricket-green UI tuned for `375px` mobile and desktop, `aria-live="polite"` scoreboard, colored last-6-balls badges (`4`/`6`/`W`/`0`), keyboard-accessible tabs, loading/empty/error states.

### Stretch / Bonus & Production Enhancements
- [ ] **G1 — Multi-Match Catalog & Match Creation UI**: Backend supports dynamic match IDs in storage, but only the `"demo"` showcase match is currently seeded and surfaced in the UI.
- [ ] **G2 — External Database Migration (PostgreSQL / SQLite)**: Currently uses atomic `data/db.json` snapshots for Render free-tier zero-setup reliability; migrating to Postgres/Redis is documented in `ARCHITECTURE.md`.
- [ ] **Bonus — Automated E2E Test Suite & CI**: Contract endpoints and 50 concurrent WebSocket connections were verified via smoke-test scripts during development, not yet packaged as a CI Playwright/Vitest suite.
- [ ] **Bonus — Horizontal Multi-Instance WS Scaling**: Single-node in-memory room map today; Redis Pub/Sub adapter design is detailed in `ARCHITECTURE.md`.

---

## AI Usage Log

- **Development Assistant**: Built and iterated with Google AI Studio to scaffold the modular Express + `ws` backend, React + Tailwind mobile-first frontend, smoke tests, and documentation.
- **Runtime AI Provider**: `@google/genai` SDK using `ai.interactions.create` (`store: false`) with model `gemini-2.5-flash` (configurable via `GEMINI_MODEL`):
  1. **Ball Commentary (`backend/src/gemini.js`)**: Generates 1-line commentary asynchronously after each ball broadcast with a `1500ms` timeout and template fallback so the live feed never stalls.
  2. **Chat Moderation (`backend/src/gemini.js` + `backend/src/moderation.js`)**: Runs a deterministic regex profanity filter first, then structured JSON toxicity classification with a `2500ms` timeout fallback.
  3. **Match Q&A (`backend/src/gemini.js`)**: Strictly grounded prompt containing only the live scorecard, batsman/bowler stats, innings summaries, and recent 24 balls with an explicit refusal instruction for unsupported facts.
