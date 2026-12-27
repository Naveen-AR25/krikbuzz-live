# Krikbuzz Live — Architecture Guide

This document outlines the system topology, core data model, reliable WebSocket replay mechanics, AI hallucination guardrails, and horizontal scaling strategy for **Krikbuzz Live**.

---

## 1. System Architecture

```mermaid
flowchart LR
    B[Browser / Mobile Client<br/>375px & Desktop] -->|HTTPS Assets| V[Vercel Static Hosting<br/>frontend/ React + Vite + Tailwind]
    B -->|REST /api/* + Bearer JWT| R[Render Web Service<br/>backend/ Node.js + Express]
    B <-->|WSS /ws?matchId=demo&since=seq| R
    R -->|Atomic Write-Rename| D[(data/db.json<br/>In-Memory Store + Snapshot)]
    R -->|Non-blocking Commentary 1.5s<br/>Chat Moderation 2.5s<br/>Grounded Q&A /ask| G[Google Gemini API<br/>gemini-2.5-flash via @google/genai]
```

### ASCII View (Quick Terminal / Reviewer Reference)

```text
+--------------------+      HTTPS (UI)      +-----------------------------+
|  Browser / Mobile  | -------------------> |  Vercel (frontend/)         |
|  useMatchStream.js |                      |  React + Vite + Tailwind    |
+--------------------+                      +-----------------------------+
       |      ^
 REST  |      |  WSS /ws?matchId=demo&since=<lastSeq>
 (JWT) |      |  (1. replay seq > since, 2. live fanout)
       v      |
+-------------------------------------------------------------------------+
|  Render Node.js (ESM) — backend/server.js                               |
|  - Express REST (/api/health, /auth, /matches/*)                        |
|  - Native ws room fanout + 25s ping/pong heartbeat                      |
|  - Always-live 3s T20 Ball Simulator + Prediction Auto-Scorer           |
|  - Sliding-window Chat Rate Limiter (5 msgs / 10s -> 429)               |
+------------------------+---------------------------+--------------------+
                         |                           |
         Atomic write    |                           | Server-side SDK
         (tmp -> rename) |                           | (store: false)
                         v                           v
              +--------------------+      +------------------------+
              |  data/db.json      |      |  Gemini 2.5 Flash API  |
              |  (Users, Matches,  |      |  - 1-line commentary   |
              |  Balls, Chat,      |      |  - JSON moderation     |
              |  Predictions)      |      |  - Grounded /ask Q&A   |
              +--------------------+      +------------------------+
```

---

## 2. Data Model

All entities are maintained in memory for sub-millisecond reads/fanout and atomically persisted to `backend/data/db.json` (temp file + `fs.renameSync`) on a 400ms debounced schedule so crashes never corrupt the snapshot.

### Users
```json
{
  "id": "usr_a1b2c3d4",
  "email": "fan@krikbuzz.live",
  "name": "Demo Fan",
  "role": "fan",
  "passwordHash": "$2a$10$...",
  "createdAt": "2026-12-27T08:30:00.000Z"
}
```
- `role` is `"fan"` (default on `/api/auth/signup`) or `"admin"` (seeded server-side).
- Passwords are never stored or returned in plaintext (`bcryptjs` with 10 salt rounds).

### Matches
```json
{
  "id": "demo",
  "title": "India vs Australia · T20 Showcase",
  "format": "T20",
  "venue": "Wankhede Stadium, Mumbai",
  "status": "LIVE",
  "innings": 1,
  "target": null,
  "battingTeam": "IND",
  "bowlingTeam": "AUS",
  "currentOver": 3,
  "legalBallsInOver": 4,
  "nextSeq": 18,
  "cycleCount": 1,
  "inningsSummaries": {},
  "balls": [],
  "predictions": [],
  "chat": []
}
```
- `nextSeq` is **strictly monotonic** and never resets even when the showcase match loops from Innings 2 back into a fresh Innings 1, preventing sequence regressions on connected clients.

### Balls (Ordered Stream Record)
```json
{
  "seq": 17,
  "matchId": "demo",
  "innings": 1,
  "over": 3,
  "ballInOver": 4,
  "runs": 4,
  "isWicket": false,
  "isLegal": true,
  "event": "4",
  "batsman": "Virat Kohli",
  "bowler": "Mitchell Starc",
  "commentary": "FOUR! Virat Kohli threads Mitchell Starc through the covers.",
  "scorecard": { "runs": 28, "wickets": 1, "overs": "2.4", "runRate": 10.5 },
  "timestamp": "2026-12-27T08:34:12.000Z"
}
```
- Overs and run rate count **legal deliveries only** (`WD` and `NB` add runs without incrementing `ballInOver`).
- Capped to the latest 600 balls per match in memory/disk while retaining monotonic `seq`.

### Predictions
```json
{
  "id": "pred_f9e8d7c6",
  "matchId": "demo",
  "userId": "usr_a1b2c3d4",
  "userName": "Demo Fan",
  "innings": 1,
  "over": 4,
  "bucket": "6-10",
  "scored": false,
  "pointsAwarded": 0,
  "exact": false,
  "actualRuns": null,
  "actualBucket": null,
  "createdAt": "2026-12-27T08:34:20.000Z"
}
```
- Uniqueness constraint: `(matchId, userId, innings, over)` — duplicates return HTTP `409`.
- Closed once any ball exists for that `(innings, over)` — returns HTTP `400`.
- Auto-scored when the 6th legal ball finishes (or when an innings ends mid-over): `10` points exact, `3` points adjacent (`0-5` ↔ `6-10` ↔ `11+`).

### ChatMessages
```json
{
  "type": "chat",
  "id": "msg_12345678",
  "userName": "Demo Fan",
  "text": "Brilliant cover drive!",
  "timestamp": "2026-12-27T08:34:30.000Z"
}
```
- Capped to the latest 200 messages per match. Only messages passing both rate limiting (`429`) and moderation (`422`) are persisted and broadcast.

---

## 3. Core Engineering Deep-Dives

### a) How a Reconnecting Fan Gets Missed Balls (Zero Data Loss)

A flaky mobile connection should never drop deliveries or render duplicates. Both server and client cooperate via a **monotonic sequence cursor (`seq`)**:

1. **Monotonic Stamp on Write**: Every delivery created by `backend/src/simulator.js` receives `seq = match.nextSeq++` and is appended to `match.balls` **before** broadcasting.
2. **Client Cursor Tracking**: `frontend/src/hooks/useMatchStream.js` stores the highest seen sequence number in `lastSeqRef` (instant synchronous read for reconnect URLs) and `lastSeq` state (for UI).
3. **Exponential Backoff Reconnect**: When `ws.onclose` fires (network blip, Render spin-up, tab sleep), the hook schedules a retry at `1s → 2s → 4s → 8s → 15s` (capped) and reconnects to:
   ```text
   ${VITE_WS_URL}/ws?matchId=demo&since=${lastSeqRef.current}
   ```
   It also listens to browser `online` / `offline` events to pause retries cleanly when offline and reconnect immediately when connectivity returns.
4. **Replay-Before-Subscribe Ordering**: In `backend/src/ws.js`, on upgrade to `/ws`, the server:
   - **Step 1:** Queries all stored balls for `matchId` with `seq > since`, sorted strictly ascending by `seq`, and sends each frame `{ type: "ball", ...ball }`.
   - **Step 2:** Only **after** the replay loop completes does it add the socket to the match's live broadcast `Set`.
   Because Node.js executes this synchronously on the single event loop between ticks, no live ball can sneak in ahead of the replay.
5. **Idempotent Client Merge**: On every incoming `type: "ball"`, the client skips it if `prev.some(b => b.seq === payload.seq)`, otherwise merges and sorts ascending by `seq`. Even if a delivery arrives during a reconnect race, it renders **exactly once**.
6. **Non-Blocking Commentary Updates**: Late AI commentary arrives as `{ type: "commentary", seq, commentary }`, patching the existing ball entry in place by `seq` without disturbing ordering or blocking ball delivery.

---

### b) How AI Hallucination Is Prevented

The `POST /api/matches/:id/ask` endpoint enforces **strict retrieval-only grounding**:

1. **Closed Context Window**: On each request, `backend/src/routes/matches.js` constructs a compact JSON snapshot computed strictly from stored server state:
   - Match metadata (`title`, `venue`, `format`, `battingTeam`, `bowlingTeam`, `target`)
   - `inningsSummaries` and current `scorecard` (`runs`, `wickets`, `overs`, `runRate`)
   - Aggregated `batsmenStats` and `bowlersStats`
   - The 24 most recent balls (`seq`, `over`, `ballInOver`, `event`, `runs`, `batsman`, `bowler`, running score)
2. **Strict System Instruction**: Every request sets `store: false` and sends:
   > *"Answer using ONLY the provided match data JSON. Never invent or guess any number or fact. If the data cannot answer the question, explicitly refuse and say you don't have that data."*
3. **Why This Works**:
   - The model is never given open-ended web search tools or prior chat turns to drift from facts.
   - Numeric totals (score, strike rate, economy, wickets) are pre-computed deterministically in `scoring.js` rather than asking the LLM to sum raw balls mentally.
   - Out-of-scope questions (e.g., *"Who won the 2011 World Cup?"*) are explicitly refused rather than answered from parametric memory.
   - If `GEMINI_API_KEY` is missing or upstream returns an error, the endpoint returns HTTP `503`/`502` instead of fabricating a fake answer.

---

### c) What Breaks First at 100,000 Concurrent Fans — and How to Scale It

Running today's single-node architecture at **100,000 concurrent fans** would hit bottlenecks in roughly this order:

1. **Single-Process WebSocket Memory, File Descriptors & CPU Fanout (Breaks First)**
   - Holding 100k TLS + `ws` sockets on one Node.js process exhausts memory (~15–30 KB/socket + buffers = 2–4 GB+) and CPU during synchronous `JSON.stringify` + `for (const client of room)` loops. Every chat message or ball triggers 100,000 `send()` syscalls, saturating the event loop and spiking tail latency.
   - **Fix:**
     - **Horizontal WebSocket Gateway Tier** behind a Layer-4/7 load balancer (e.g., 10–20 stateless WS nodes handling 5k–10k connections each, tuning Linux `ulimit -n` and TCP keepalives).
     - **Redis Pub/Sub (or NATS/Kafka)** as the cross-node event bus: the match simulator/producer publishes each ball once to `match:demo`; every WS node subscribes and fans out locally.
     - **Serialize Once, Batch High-Frequency Events**: Pre-serialize payloads once per node, and coalesce rapid chat messages into 100–250ms micro-batches (or sample/shard chat rooms into regional channels so 100k users don't receive 5,000 msgs/sec).

2. **Thundering Herd on Reconnect / `since=<seq>` Replay**
   - After a brief network blip, 20k clients reconnecting simultaneously and pulling `match.balls` or calling `/api/matches/demo` hammers both Node CPU and DB.
   - **Fix:**
     - Cache the last N balls (e.g., Redis Stream `XREAD` or sorted set keyed by `seq`) with zero disk I/O.
     - Serve `GET /api/matches/:id` and `GET /api/matches/:id/leaderboard` via CDN edge caching (`Cache-Control: public, s-maxage=1, stale-while-revalidate=2`) so 99% of REST polling never hits origin.
     - Add jitter to client exponential backoff (`delay * (0.5 + Math.random() * 0.5)`) so reconnecting clients spread smoothly over time.

3. **File-Backed `data/db.json` Persistence & In-Memory State Divergence**
   - `fs.writeFileSync` + `JSON.stringify(state)` on a single local JSON file cannot be shared across multiple backend replicas and blocks the event loop as `predictions`/`chat`/`balls` grow.
   - **Fix:** Move durable state to **PostgreSQL** (with indexed `(match_id, seq)` and unique `(match_id, user_id, innings, over)` constraints) + **Redis** for hot scoreboard cache, rate-limit counters (distributed sliding window via Lua script), and leaderboards (`ZADD` / `ZREVRANGE`).

4. **Gemini API Rate Limits, Cost & Latency**
   - Calling Gemini per chat message (say 500–2,000 msgs/sec at peak) or per `/ask` question blows through token/RPM quotas and adds seconds of latency.
   - **Fix:**
     - **Commentary:** Already happens once per ball (1 call / 3s regardless of fan count) and broadcasts the single generated string to all 100k fans via Redis Pub/Sub.
     - **Chat Moderation:** Filter obvious abuse with local regex / lightweight on-box ML classifier (e.g., Perspective-style or small toxicity model) first; queue only borderline messages to Gemini asynchronously in batches.
     - **`/ask` Q&A:** Cache answers by normalized question hash + current `lastSeq` in Redis (e.g., 10s TTL) so 5,000 fans asking *"What is the current score?"* trigger at most **one** Gemini call, and enforce per-IP/per-user rate limits + a bounded worker queue.
