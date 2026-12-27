import { WebSocket, WebSocketServer } from 'ws';
import { config } from './config.js';
import { getBallsSince, getMatch } from './store.js';

// Map of matchId -> Set<WebSocket>
const rooms = new Map();
let wssInstance = null;
let heartbeatTimer = null;

function addClientToRoom(matchId, ws) {
  if (!rooms.has(matchId)) {
    rooms.set(matchId, new Set());
  }
  rooms.get(matchId).add(ws);
}

function removeClientFromRoom(matchId, ws) {
  const room = rooms.get(matchId);
  if (!room) return;
  room.delete(ws);
  if (room.size === 0) {
    rooms.delete(matchId);
  }
}

function safeSend(ws, payloadString) {
  if (ws.readyState !== WebSocket.OPEN) return false;
  try {
    ws.send(payloadString);
    return true;
  } catch {
    return false;
  }
}

/**
 * Broadcasts a JSON event object to every connected WebSocket client subscribed to matchId.
 */
export function broadcastToMatch(matchId, messageObject) {
  const room = rooms.get(matchId);
  if (!room || room.size === 0) return 0;

  const serialized = JSON.stringify(messageObject);
  let sentCount = 0;
  for (const client of room) {
    if (safeSend(client, serialized)) {
      sentCount += 1;
    }
  }
  return sentCount;
}

export function getConnectedClientCount(matchId) {
  if (matchId) {
    return rooms.get(matchId)?.size || 0;
  }
  let total = 0;
  for (const room of rooms.values()) {
    total += room.size;
  }
  return total;
}

/**
 * Attaches native WebSocket server at /ws?matchId=<id>&since=<seq> to an existing Node HTTP server.
 * Coexists cleanly with Vite HMR/dev upgrades by only handling pathname === "/ws".
 */
export function attachWebSocketServer(httpServer) {
  if (wssInstance) return wssInstance;

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 64 * 1024,
  });

  wss.on('connection', (ws, req) => {
    const requestUrl = new URL(req.url || '/ws', 'http://localhost');
    const rawMatchId = (requestUrl.searchParams.get('matchId') || config.demoMatchId).trim();
    const matchId = /^[a-zA-Z0-9_-]{1,40}$/.test(rawMatchId) ? rawMatchId : config.demoMatchId;
    const rawSince = Number.parseInt(requestUrl.searchParams.get('since') || '0', 10);
    const since = Number.isFinite(rawSince) && rawSince >= 0 ? rawSince : 0;

    ws.isAlive = true;
    ws.matchId = matchId;

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    const match = getMatch(matchId);
    if (!match) {
      safeSend(
        ws,
        JSON.stringify({
          type: 'error',
          error: `Match "${matchId}" not found.`,
        })
      );
      ws.close(1008, 'Match not found');
      return;
    }

    // 1. Replay every stored ball with seq > since in ascending order FIRST
    const replayBalls = getBallsSince(match, since);
    for (const ball of replayBalls) {
      safeSend(ws, JSON.stringify({ type: 'ball', ...ball }));
    }

    // 2. Register socket in room for live fanout (<1s)
    addClientToRoom(matchId, ws);

    ws.on('close', () => {
      removeClientFromRoom(matchId, ws);
    });

    ws.on('error', () => {
      removeClientFromRoom(matchId, ws);
    });
  });

  // Handle only /ws upgrade requests so other WS handlers (e.g., Vite) are untouched
  httpServer.on('upgrade', (request, socket, head) => {
    let pathname = '';
    try {
      const parsed = new URL(request.url || '/', 'http://localhost');
      pathname = parsed.pathname;
    } catch {
      socket.destroy();
      return;
    }

    if (pathname !== '/ws') {
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  // Keep 50+ concurrent connections healthy by pruning dead sockets every 25s
  heartbeatTimer = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        if (ws.matchId) removeClientFromRoom(ws.matchId, ws);
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      try {
        ws.ping();
      } catch {
        if (ws.matchId) removeClientFromRoom(ws.matchId, ws);
        ws.terminate();
      }
    }
  }, 25_000);

  if (typeof heartbeatTimer.unref === 'function') {
    heartbeatTimer.unref();
  }

  wssInstance = wss;
  return wss;
}
