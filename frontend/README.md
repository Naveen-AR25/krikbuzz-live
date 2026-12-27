# Krikbuzz Live Frontend

Mobile-first React + Vite + Tailwind CSS client for **Krikbuzz Live**.

## Quick Start

```bash
cd frontend
npm install
cp .env.example .env   # Point VITE_API_URL and VITE_WS_URL to your backend
npm run dev
```

## Environment Variables

- `VITE_API_URL` — Backend HTTP origin (e.g., `https://krikbuzz-backend.onrender.com`).
- `VITE_WS_URL` — Backend WebSocket origin (e.g., `wss://krikbuzz-backend.onrender.com`).

When omitted, both fall back automatically to the current browser origin.

## Highlights

- **Reliable WebSocket Reconnect (`src/hooks/useMatchStream.js`)** — Tracks monotonic `lastSeq`, connects to `${VITE_WS_URL}/ws?matchId=demo&since=${lastSeq}`, reconnects with exponential backoff, and deduplicates replayed deliveries by `seq`.
- **Responsive Scoreboard Header** — `LIVE` indicator, live/reconnecting/offline status, `aria-live="polite"` score, overs, run rate, last 6 balls colored badges (`4`=blue, `6`=green, `W`=red, `0`=gray), and admin-only **Simulate Ball** trigger.
- **4 Keyboard-Accessible Tabs** — Desktop top tabs + mobile thumb-zone bottom bar (`Live Feed`, `Predict` + Leaderboard, `Fan Chat` with HTTP 429/422 inline states, and `Ask AI` with quick-tap suggestion chips).
- **Session Handling** — JWT Bearer token is held in React memory (never persisted to `localStorage`) with a Login/Sign Up modal and demo fan credentials hint (`fan@krikbuzz.live` / `Fan@123`).
